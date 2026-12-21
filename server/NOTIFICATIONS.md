# Notifications

Assignments notify the new assignee when a task is created or its assignee changes. New comments notify the assignee and reporter, deduplicated and excluding the author. Recipients must currently have project access.

Notification rows and inbox refresh delivery records are created in the same PostgreSQL transaction as the action. The BullMQ worker processes pending delivery records and publishes a recipient ID through Redis. Subscribed API instances emit notifications:changed to the user's connected sockets. Events contain no task details. Clients reload their own inbox. Reconnects and a 30-second refresh recover missed events.

GET /api/notifications?page=1 returns up to 20 notifications, unreadCount and hasMore. PATCH /api/notifications/:id/read marks one read. PATCH /api/notifications/read-all marks all visible notifications read. Every endpoint requires an access token, scopes results to that user and rechecks project access. Other users' notification IDs return 404.

The header inbox shows task titles, unread counts, pagination and read controls. Task deletion cascades to notifications. Removing project access hides historical notifications; restoring access makes surviving history visible again. Notification history uses the task's current title.

Run npm test from server for ownership, read state, revoked access and Redis delivery tests. See [the BullMQ worker guide](JOBS.md) for startup, delivery tracking and recovery.
