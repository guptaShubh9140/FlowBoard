# Running the FlowBoard notification worker

Start Redis and PostgreSQL. Use the same DATABASE_URL and REDIS_URL in the API and worker. Run these commands from the project root in separate terminals.

```sh
npm --prefix server run dev
npm --prefix server run worker
```

For a compiled deployment, build once and run the start and worker:start scripts as separate processes. The worker accepts SIGINT and SIGTERM to finish active work before exit.

## Delivery and recovery

The task or comment transaction stores the notification and a NotificationDelivery row together. Marking notifications read also schedules a refresh. The worker scans every half second for up to 100 pending rows and uses the delivery ID as the BullMQ job ID. Only that ID goes into the queue.

The worker publishes a recipient ID over Redis. Subscribed API instances send notifications:changed to that user's active sockets. Completed means at least one API subscriber received the publication. Offline browsers load the durable inbox when they reconnect. Duplicate refreshes can occur after a crash and do not create duplicate notifications.

If Redis loses its queue, the worker revisits unfinished rows after one minute. Five automatic attempts use exponential backoff starting at one second. Failed rows remain available in PostgreSQL. To inspect the counts and the 20 most recent failures, run:

```sh
npm --prefix server run jobs:status
```

After correcting the failure, replace DELIVERY_UUID with the ID of a failed row.

```sh
npm --prefix server run jobs:retry -- DELIVERY_UUID
```

This resets the failed delivery for the next worker poll. Completed jobs are removed from Redis. PostgreSQL retains delivery records until the associated user is deleted. For production, configure Redis with noeviction and plan a retention policy for completed records.

The worker handles in-app inbox updates. Email and scheduled reminders are outside this implementation.
