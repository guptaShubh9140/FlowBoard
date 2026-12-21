import { Router } from "express";
import * as workspace from "../controllers/workspaceController";
import { authenticate } from "../middleware/authMiddleware";
import projectRoutes from "./projectRoutes";

const router = Router();
router.use(authenticate);
router.post("/", workspace.createWorkspace);
router.get("/", workspace.getMyWorkspaces);
router.get("/:workspaceId", workspace.getWorkspaceById);
router.patch("/:workspaceId", workspace.updateWorkspace);
router.delete("/:workspaceId", workspace.deleteWorkspace);

router.get("/:workspaceId/members", workspace.getWorkspaceMembers);
router.post("/:workspaceId/members", workspace.addWorkspaceMember);
router.patch("/:workspaceId/members/:userId", workspace.updateMemberRole);
router.delete("/:workspaceId/members/:userId", workspace.removeWorkspaceMember);
router.post("/:workspaceId/leave", workspace.leaveWorkspace);
router.post("/:workspaceId/transfer-ownership", workspace.transferOwnership);
router.use("/:workspaceId/projects", projectRoutes);

export default router;
