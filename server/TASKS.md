# Tasks and comments

Start the backend with `npm run dev` from `server`. Use the access token returned by login as `Authorization: Bearer <token>` and send JSON bodies with `Content-Type: application/json`.

All paths below are relative to `/api/workspaces/:workspaceId/projects/:projectId/boards/:boardId`. Get that board first to find the column IDs and the cards in each column. The column determines a task's status.

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/tasks` | Append a task to a column. The caller becomes the reporter. |
| GET | `/tasks` | List in column and card order. Filter by `columnId`, `priority` or `assigneeId`. |
| GET | `/tasks/:taskId` | Read one task. |
| PATCH | `/tasks/:taskId` | Change title, description, priority, due date or assignee. |
| PATCH | `/tasks/:taskId/move` | Move to a final zero-based position in the same or another column. |
| DELETE | `/tasks/:taskId` | Delete the task and its comments. Board activity survives. |
| GET, POST | `/tasks/:taskId/comments` | Read comments oldest first or post a comment. |
| PATCH, DELETE | `/tasks/:taskId/comments/:commentId` | Edit or delete your own comment. |
| GET | `/tasks/:taskId/activity` | Read task history, newest first. |
| GET | `/activity` | Read board history, including deleted task events. |

## Example workflow

Create a card with `POST /tasks`. Replace the angle-bracket values with UUIDs. Only title and columnId are required.

```json
{
  "title": "Implement login",
  "columnId": "<backlog-column-id>",
  "description": "Return an access token after login.",
  "priority": "HIGH",
  "assigneeId": "<project-member-user-id>",
  "dueDate": "2027-01-15"
}
```

Use the returned `task.id` for the following calls.

- Move to the top of In Progress with `PATCH /tasks/:taskId/move` and `{"columnId":"<in-progress-column-id>","position":0}`.
- Add a comment with `POST /tasks/:taskId/comments` and `{"content":"Ready for review"}`.
- Clear the due date and assignment with `PATCH /tasks/:taskId` and `{"dueDate":null,"assigneeId":null}`.

Priority defaults to `MEDIUM`. Other choices are `LOW`, `HIGH` and `URGENT`. A date without a time means midnight UTC. ISO timestamps must have a UTC designator or an explicit offset.

## Permissions and lifecycle

Owners, admins and project managers with access can manage tasks. Developers in the project can read the board, comment and move cards assigned to them. Only a comment's author can edit or delete it. Assignments require project membership, including for owners and admins. Removing membership unassigns the affected tasks.

A nonempty column returns 409 on deletion. Move its tasks first. Deleting a board deletes its tasks, comments and history. Deleting a single task leaves its activity on the board, including prior field changes.

## Verification

Run `npm test` from `server`. Tests create and remove an isolated local PostgreSQL database and require a local database role with permission to create databases. For fresh installations, run `npm run generate` before building and `npm run migrate` to apply the checked-in migrations. The task position constraint is deferred in SQL to allow temporary overlaps during a move.
