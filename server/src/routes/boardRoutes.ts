import { Router } from "express";
import * as board from "../controllers/boardController";

import taskRoutes from "./taskRoutes";
import { listBoardActivity } from "../controllers/taskController";

const router = Router({ mergeParams: true });
router.get("/", board.listBoards);
router.post("/", board.createBoard);
router.get("/:boardId", board.getBoard);
router.patch("/:boardId", board.renameBoard);
router.delete("/:boardId", board.deleteBoard);
router.post("/:boardId/columns", board.addColumn);
router.patch("/:boardId/columns/reorder", board.reorderColumns);
router.patch("/:boardId/columns/:columnId", board.renameColumn);
router.delete("/:boardId/columns/:columnId", board.deleteColumn);

router.use("/:boardId/tasks", taskRoutes);
router.get("/:boardId/activity", listBoardActivity);

export default router;

