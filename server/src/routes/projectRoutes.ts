import { Router } from "express";
import * as project from "../controllers/projectController";

import boardRoutes from "./boardRoutes";

const router = Router({ mergeParams: true });
router.get("/", project.listProjects);
router.post("/", project.createProject);
router.get("/:projectId", project.getProject);
router.patch("/:projectId", project.updateProject);
router.delete("/:projectId", project.deleteProject);
router.get("/:projectId/members", project.listProjectMembers);
router.post("/:projectId/members", project.addProjectMember);
router.delete("/:projectId/members/:userId", project.removeProjectMember);

router.use("/:projectId/boards", boardRoutes);

export default router;

