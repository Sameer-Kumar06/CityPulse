import {Router} from 'express';
import {
    createUser,
    updateUser,
    getUserByUid,
    updateLocation,
    deleteUser,
    getUserIssues,
    getUserUpvotes
} from "../controllers/user.controller.js";

const router = Router();

router.post("/", createUser);
router.put("/:uid", updateUser);
router.get("/:uid", getUserByUid);
router.patch("/:uid/location", updateLocation);
router.delete("/:uid", deleteUser);
router.get("/:uid/issues", getUserIssues);
router.get("/:uid/upvotes", getUserUpvotes);

export default router;
