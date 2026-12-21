const assert = require("node:assert/strict");

module.exports = async function testTasks({ t, call, p, owner, adminUser, pm, dev, outsider, other, prisma }) {
  const boards = p + "/boards";
  const createBoard = async name => (await call(pm, "POST", boards, 201, { name })).board;
  const board = await createBoard("Task tests");
  const second = await createBoard("Separate board");
  const b = boards + "/" + board.id;
  const tasks = b + "/tasks";
  const [a, dest, done] = board.columns.map(c => c.id);
  const foreign = second.columns[0].id;
  const make = async (title, extra = {}) =>
    (await call(pm, "POST", tasks, 201, { title, columnId: a, ...extra })).task;
  const move = (user, id, columnId, position, expected = 200) =>
    call(user, "PATCH", tasks + "/" + id + "/move", expected, { columnId, position });
  const checkOrder = async (columnId, expected) => {
    const res = await call(dev, "GET", tasks + "?columnId=" + columnId, 200);
    assert.deepEqual(res.tasks.map(task => task.id), expected);
    assert.deepEqual(res.tasks.map(task => task.position), expected.map((_, i) => i));
  };

  await call(null, "GET", tasks, 401);
  await call(outsider, "GET", tasks, 404);
  await call(dev, "POST", tasks, 403, { title: "Forbidden", columnId: a });
  await call(pm, "POST", tasks, 404, { title: "Foreign", columnId: foreign });
  for (const invalid of [{title:" "}, {priority:"INVALID"}, {dueDate:"2026-02-30"},
    {assigneeId: outsider.id}, {assigneeId: adminUser.id}, {reporterId: dev.id}]) {
    await call(pm, "POST", tasks, 400, { title: "Bad", columnId: a, ...invalid });
  }
  const first = await make(" API ", {
    description: "Implement", assigneeId: dev.id, priority: "HIGH", dueDate: "2027-01-10",
  });
  const path = tasks + "/" + first.id;
  const [two, three] = await Promise.all([make("Two"), make("Three")]);
  const [left, right] = [two, three].sort((x, y) => x.position - y.position);
  assert.equal(first.title, "API");
  assert.equal(first.reporterId, pm.id);
  assert.equal(first.dueDate, "2027-01-10T00:00:00.000Z");
  assert.equal(first.assigneeId, dev.id);
  assert.equal(left.priority, "MEDIUM");
  await checkOrder(a, [first.id, left.id, right.id]);

  await t.test("scope, assignments and task edits", async () => {
    await call(owner, "GET", boards + "/" + second.id + "/tasks/" + first.id, 404);
    await call(owner, "GET", other + "/projects/" + p.split("/").pop() + "/boards/" + board.id + "/tasks", 404);
    await call(dev, "PATCH", path, 403, { priority: "LOW" });
    await call(dev, "DELETE", path, 403);
    await call(pm, "PATCH", path, 400, {});
    await call(pm, "PATCH", path, 400, { position: 1 });
    await call(pm, "PATCH", path, 400, { assigneeId: outsider.id });
    await call(pm, "DELETE", b + "/columns/" + a, 409);
    const { task } = await call(owner, "PATCH", path, 200, {
      title: "Final", description: null, priority: "URGENT", dueDate: null, assigneeId: null,
    });
    assert.equal(task.assigneeId, null);
    assert.equal(task.dueDate, null);
    assert.equal(task.description, null);
    await move(dev, first.id, dest, 0, 403);
    await call(adminUser, "PATCH", path, 200, { assigneeId: dev.id });
    const filtered = await call(dev, "GET", tasks + "?assigneeId=" + dev.id + "&priority=URGENT", 200);
    assert.deepEqual(filtered.tasks.map(task => task.id), [first.id]);
    assert.equal((await call(dev, "GET", path, 200)).task.title, "Final");
  });

  await t.test("move and reorder cards without gaps or duplicates", async () => {
    await move(dev, left.id, dest, 0, 403);
    await move(dev, first.id, foreign, 0, 404);
    await move(dev, first.id, a, -1, 400);
    await move(dev, first.id, a, 3, 400);
    await move(dev, first.id, dest, 1, 400);
    await move(dev, first.id, a, 2);
    await checkOrder(a, [left.id, right.id, first.id]);
    await move(dev, first.id, a, 0);
    await checkOrder(a, [first.id, left.id, right.id]);
    await move(pm, left.id, dest, 0);
    await move(dev, first.id, dest, 0);
    await checkOrder(a, [right.id]);
    await checkOrder(dest, [first.id, left.id]);
    const saved = (await call(dev, "GET", b, 200)).board;
    assert.deepEqual(saved.columns[1].tasks.map(task => task.id), [first.id, left.id]);
    await Promise.all([move(pm, left.id, done, 0), move(pm, right.id, done, 0)]);
    const { tasks: moved } = await call(owner, "GET", tasks + "?columnId=" + done, 200);
    assert.deepEqual(moved.map(r => r.position), [0, 1]);
    assert.deepEqual(new Set(moved.map(r => r.id)), new Set([left.id, right.id]));
    await checkOrder(a, []);
    await checkOrder(dest, [first.id]);
    await call(pm, "DELETE", tasks + "/" + moved[0].id, 200);
    await checkOrder(done, [moved[1].id]);
  });

  await t.test("comment ownership, history and deletion", async () => {
    const comments = path + "/comments";
    await call(dev, "POST", comments, 400, { content: " " });
    const { comment } = await call(dev, "POST", comments, 201, { content: "  Ready  " });
    assert.equal(comment.content, "Ready");
    assert.deepEqual(comment.author, { id: dev.id, name: dev.name });
    const url = comments + "/" + comment.id;
    await call(owner, "DELETE", url, 403);
    await call(pm, "PATCH", url, 403, { content: "Oops" });
    const unrelated = await make("Separate");
    await call(dev, "DELETE", tasks + "/" + unrelated.id + "/comments/" + comment.id, 404);
    await call(dev, "PATCH", url, 200, { content: "Done" });
    assert.equal((await call(pm, "GET", comments, 200)).comments[0].content, "Done");
    await call(dev, "DELETE", url, 200);
    assert.deepEqual((await call(owner, "GET", comments, 200)).comments, []);
    await call(pm, "POST", comments, 201, { content: "Will cascade" });
    const { activity } = await call(dev, "GET", path + "/activity", 200);
    assert.ok(activity.every(e => e.taskId === first.id && e.boardId === board.id));
    assert.deepEqual(new Set(activity.map(e => e.action)), new Set([
      "CREATED", "UPDATED", "MOVED", "COMMENT_ADDED", "COMMENT_EDITED", "COMMENT_DELETED",
    ]));
    assert.equal(activity.filter(e => e.action === "MOVED").length, 3);
    await call(pm, "DELETE", path, 200);
    await call(owner, "GET", path, 404);
    assert.equal(await prisma.comment.count({ where: { taskId: first.id } }), 0);
    const history = (await call(owner, "GET", b + "/activity", 200)).activity;
    assert.ok(history.some(e => e.taskId === first.id && e.action === "DELETED"));
    await call(outsider, "GET", b + "/activity", 404);
  });

  await t.test("membership removal unassigns tasks and revokes access", async () => {
    const task = await make("Handoff", { assigneeId: dev.id });
    const url = tasks + "/" + task.id;
    const team = p + "/members";
    await call(pm, "DELETE", team + "/" + dev.id, 200);
    await call(dev, "GET", url, 404);
    assert.equal((await call(pm, "GET", url, 200)).task.assigneeId, null);
    const events = (await call(pm, "GET", url + "/activity", 200)).activity;
    assert.ok(events.some(e => e.action === "UNASSIGNED" && e.details.previousAssigneeId === dev.id));
    await call(pm, "POST", team, 201, { userId: dev.id });
    await call(pm, "PATCH", url, 200, { assigneeId: dev.id });
    const members = p.split("/projects/")[0] + "/members";
    await call(owner, "DELETE", members + "/" + dev.id, 200);
    assert.equal((await call(pm, "GET", url, 200)).task.assigneeId, null);
    await call(owner, "POST", members, 201, { email: dev.email });
    await call(pm, "POST", team, 201, { userId: dev.id });
    await call(owner, "DELETE", b, 200);
    assert.equal(await prisma.taskActivity.count({ where: { boardId: board.id } }), 0);
    assert.equal(await prisma.task.count({ where: { id: task.id } }), 0);
  });
};
