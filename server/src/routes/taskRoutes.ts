import { Router } from "express";
import * as task from "../controllers/taskController";
import * as comment from "../controllers/commentController";

const router = Router({ mergeParams: true });
router.get("/", task.listTasks);
router.post("/", task.createTask);
router.get("/:taskId", task.getTask);
router.patch("/:taskId", task.editTask);
router.patch("/:taskId/move", task.moveTask);
router.delete("/:taskId", task.deleteTask);
router.get("/:taskId/activity", task.listTaskActivity);
router.get("/:taskId/comments", comment.listComments);
router.post("/:taskId/comments", comment.addComment);
router.patch("/:taskId/comments/:commentId", comment.editComment);
router.delete("/:taskId/comments/:commentId", comment.deleteComment);

export default router;
