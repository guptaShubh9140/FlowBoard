export type BoardEvent = {
  name: "task:created" | "task:updated" | "task:assigned" | "task:moved" | "task:deleted"
    | "comment:created" | "comment:updated" | "comment:deleted"
    | "board:updated";
  boardId: string;
  taskId?: string;
  commentId?: string;
};

export type Publish = (workspaceId: string, events: BoardEvent[], checkAccess: boolean) => Promise<void>;

