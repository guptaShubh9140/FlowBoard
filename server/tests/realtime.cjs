const assert = require("node:assert/strict");
const { io: connect } = require("socket.io-client");
const jwt = require("jsonwebtoken");

function nextEvent(socket, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Missing " + event)), 4000);
    socket.once(event, payload => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

module.exports = async ({ t, call, p, owner, pm, dev, outsider, generateAccessToken, origin, io }) => {
  async function open(token, event = "connect") {
    const socket = connect(origin, {
      auth: { token }, reconnection: false, autoConnect: false, forceNew: true,
      transports: ["websocket"],
    });
    t.after(() => socket.disconnect());
    const ready = nextEvent(socket, event);
    socket.connect();
    await ready;
    return socket;
  }
  await open("broken", "connect_error");
  await open(jwt.sign({ userId: dev.id }, process.env.JWT_ACCESS_SECRET, { expiresIn: -1 }), "connect_error");
  const [manager, developer, guest, separate] = await Promise.all(
    [pm, dev, outsider, owner].map(user => open(generateAccessToken(user.id))));
  const boards = p + "/boards";
  const create = async name => (await call(pm, "POST", boards, 201, { name })).board;
  const board = await create("Live");
  const other = await create("Other live");
  const boardId = board.id;
  const b = boards + "/" + boardId;
  const tasks = b + "/tasks";
  const join = (socket, id) => socket.timeout(3000).emitWithAck("board:join", { boardId: id });
  assert.equal((await join(guest, boardId)).ok, false);
  assert.equal((await join(developer, "invalid")).ok, false);
  assert.ok((await join(manager, boardId)).ok);
  assert.ok((await join(developer, boardId)).ok);
  assert.ok((await join(separate, other.id)).ok);
  const leaked = [];
  separate.onAny(name => leaked.push(name));
  guest.onAny(name => leaked.push(name));
  const created = nextEvent(developer, "task:created");
  const mirrored = nextEvent(manager, "task:created");
  const { task } = await call(pm, "POST", tasks, 201, {
    title: "Live task", columnId: board.columns[0].id,
  });
  const url = tasks + "/" + task.id;
  assert.deepEqual(await created, { boardId, taskId: task.id });
  assert.deepEqual(await mirrored, { boardId, taskId: task.id });
  const assignment = nextEvent(developer, "task:assigned");
  const updated = nextEvent(developer, "task:updated");
  await call(pm, "PATCH", url, 200, { assigneeId: dev.id });
  await Promise.all([assignment, updated]);
  const moves = [];
  manager.on("task:moved", data => moves.push(data));
  await call(dev, "PATCH", url + "/move", 400, { columnId: board.columns[1].id, position: 2 });
  const moved = nextEvent(manager, "task:moved");
  await call(dev, "PATCH", url + "/move", 200, { columnId: board.columns[1].id, position: 0 });
  await moved;
  assert.equal((await call(pm, "GET", url, 200)).task.columnId, board.columns[1].id);
  const added = nextEvent(manager, "comment:created");
  const { comment } = await call(dev, "POST", url + "/comments", 201, { content: "Testing" });
  assert.deepEqual(await added, { boardId, taskId: task.id, commentId: comment.id });
  const commentPath = url + "/comments/" + comment.id;
  const edited = nextEvent(manager, "comment:updated");
  await call(dev, "PATCH", commentPath, 200, { content: "Edited" });
  await edited;
  const removed = nextEvent(manager, "comment:deleted");
  await call(dev, "DELETE", commentPath, 200);
  await removed;
  assert.equal(moves.length, 1);
  assert.deepEqual(leaked, []);

  assert.ok((await manager.timeout(3000).emitWithAck("board:leave", { boardId })).ok);
  assert.equal(io.sockets.sockets.get(manager.id).rooms.has("board:" + boardId), false);
  assert.ok((await join(manager, boardId)).ok);
  const revoked = nextEvent(developer, "board:unavailable");
  const unassigned = nextEvent(manager, "task:assigned");
  developer.on("task:assigned", () => leaked.push("revoked assignment"));
  await call(pm, "DELETE", p + "/members/" + dev.id, 200);
  await Promise.all([revoked, unassigned]);
  assert.equal((await join(developer, boardId)).ok, false);
  assert.deepEqual(leaked, []);
  await call(pm, "POST", p + "/members", 201, { userId: dev.id });
  const reconnected = nextEvent(developer, "connect");
  developer.disconnect().connect();
  await reconnected;
  assert.ok((await join(developer, boardId)).ok);
  const deletion = nextEvent(developer, "task:deleted");
  await call(pm, "DELETE", url, 200);
  await deletion;
  const renamed = nextEvent(developer, "board:updated");
  await call(pm, "PATCH", b, 200, { name: "Renamed" });
  await renamed;
  const unavailable = nextEvent(developer, "board:unavailable");
  await call(owner, "DELETE", b, 200);
  await unavailable;
  const short = await open(jwt.sign({ userId: dev.id }, process.env.JWT_ACCESS_SECRET, { expiresIn: 2 }));
  assert.equal(await nextEvent(short, "disconnect"), "io server disconnect");
};
