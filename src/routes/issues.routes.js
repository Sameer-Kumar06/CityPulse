import { Router } from "express";
import {
  createIssue,
  acceptIssue,
  completeIssueStep,
  rejectIssue,
  getIssueById,
  getUserIssues,
  toggleUpvoteIssue,
  getUpvotedIssues,
} from "../controllers/issues.controller.js";


const router = Router();

router.post("/", createIssue);
router.post("/:issueId/accept", acceptIssue);
router.post("/:id/complete", completeIssueStep);
router.post("/:issueId/reject", rejectIssue);

router.get("/:id", getIssueById);
router.get("/user/:uid", getUserIssues);
router.get("/upvoted/:uid", getUpvotedIssues);
router.post("/:issueId/upvote", toggleUpvoteIssue);




export default router;
