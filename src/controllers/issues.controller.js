import { Issues } from "../models/issues.model.js";
import { User } from "../models/user.model.js";
import { Department } from "../models/department.model.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  getPriorityScore,
  getSummary,
  verifyDepartmentsWithML,
} from "../services/MLServices.js";

//---------------------------------- Issue Lifecycle Controllers ---------------------------------------------- //

const createIssue = asyncHandler(async (req, res) => {
  const {
    uid,
    title,
    category,
    description,
    photoUrls,
    latitude,
    longitude,
    departments,
  } = req.body;

  if (
    !uid ||
    !title ||
    !category ||
    !description ||
    latitude == null ||
    longitude == null ||
    !departments ||
    !Array.isArray(departments) ||
    departments.length === 0
  ) {
    throw new ApiError(
      400,
      "uid, title, category, description, latitude, longitude and departments are required"
    );
  }

  const user = await User.findOne({ uid });
  if (!user) throw new ApiError(404, "User not found");

  // ✅ Verify with ML model
  const verifiedDepartments = await verifyDepartmentsWithML(
    description,
    departments
  );
  if (!verifiedDepartments || verifiedDepartments.length === 0) {
    throw new ApiError(400, "No valid departments found for this issue");
  }

  const priorityScore = await getPriorityScore(description);
  let priority = "medium";
  if (priorityScore < 0.4) priority = "low";
  else if (priorityScore > 0.8) priority = "high";

  const summary = await getSummary(description);

  // ✅ Initial assignments: first = pending, rest = waiting
  const assignments = await Promise.all(
    verifiedDepartments.map(async (deptId, idx) => {
      const dept = await Department.findById(deptId).populate(
        "supervisor",
        "_id"
      );
      if (!dept) throw new ApiError(400, `Department not found: ${deptId}`);

      return {
        departmentId: dept._id,
        assignedTo: dept.supervisor?._id || null,
        status: idx === 0 ? "pending" : "waiting", // first dept pending, others wait
      };
    })
  );

  const issue = await Issues.create({
    userId: user._id,
    title,
    category,
    description,
    summary,
    photoUrls,
    priority,
    location: {
      type: "Point",
      coordinates: [longitude, latitude],
    },
    assignments,
    events: [
      {
        type: "submitted",
        byUser: user._id,
        notes: "Issue submitted",
      },
    ],
    status: "submitted", // overall issue status
  });

  const createdIssue = await Issues.findById(issue._id)
    .populate("userId", "name email")
    .populate("assignments.departmentId", "name")
    .populate("assignments.assignedTo", "name email")
    .select("-__v");

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        createdIssue,
        "Issue created and awaiting first department acceptance"
      )
    );
});

const acceptIssue = asyncHandler(async (req, res) => {
  const { issueId } = req.params;
  const { supervisorUid } = req.body; // ✅ Supervisor user uid

  // Find supervisor
  const supervisor = await User.findOne({ uid: supervisorUid });
  if (!supervisor) {
    throw new ApiError(404, "Supervisor not found");
  }

  const issue = await Issues.findById(issueId);
  if (!issue) {
    throw new ApiError(404, "Issue not found");
  }

  // Get current active assignment
  const currentAssignment = issue.assignments.find(
    (a) => a.status === "pending"
  );
  if (!currentAssignment) {
    throw new ApiError(400, "No pending assignment for this issue");
  }

  // Verify supervisor belongs to current department
  const department = await Department.findById(currentAssignment.departmentId);
  if (!department) {
    throw new ApiError(404, "Department not found");
  }

  console.log("department.supervisor:", department.supervisor);
  console.log(department.name);

  console.log(await User.findById(department.supervisor));
  console.log("supervisor._id:", supervisor._id);
  console.log(await User.findById(supervisor._id));

  if (!department.supervisor.equals(supervisor._id)) {
    throw new ApiError(
      403,
      "Supervisor does not belong to the current department"
    );
  }

  // Accept: assign supervisor and mark in progress
  currentAssignment.assignedTo = supervisor._id;
  currentAssignment.status = "in_progress";
  currentAssignment.assignedAt = new Date();

  issue.status = "in_progress";
  issue.events.push({
    type: "assigned",
    byUser: supervisor._id,
    notes: `Issue accepted by department: ${department.name}`,
  });

  await issue.save();

  return res
    .status(200)
    .json(
      new ApiResponse(200, issue, "Issue accepted and assigned to supervisor")
    );
});

const completeIssueStep = asyncHandler(async (req, res) => {
  const { id } = req.params; // issue ID
  const { uid } = req.body; // supervisor uid completing

  const issue = await Issues.findById(id).populate("assignments.departmentId");
  if (!issue) throw new ApiError(404, "Issue not found");

  // get supervisor user from uid
  const supervisor = await User.findOne({ uid });
  if (!supervisor) throw new ApiError(404, "Supervisor not found");

  // sort assignments by step to maintain ML order
  issue.assignments.sort((a, b) => a.step - b.step);

  // find current in-progress assignment
  const currentIdx = issue.assignments.findIndex(
    (a) => a.status === "in_progress"
  );
  if (currentIdx === -1) throw new ApiError(400, "No department in progress");

  const currentAssignment = issue.assignments[currentIdx];

  // ✅ check if this supervisor belongs to the current department
  const currentDept = await Department.findById(currentAssignment.departmentId);
  if (!currentDept) throw new ApiError(404, "Current department not found");

  if (String(currentDept.supervisor) !== String(supervisor._id)) {
    throw new ApiError(
      403,
      "Supervisor does not belong to the current department"
    );
  }

  // ✅ mark current department as completed
  currentAssignment.status = "completed";
  currentAssignment.completedAt = new Date();

  issue.events.push({
    type: "status_change",
    byUser: supervisor._id,
    notes: `Department "${currentDept.name}" work completed`,
  });

  // ✅ move to next department if exists
  if (currentIdx + 1 < issue.assignments.length) {
    const nextAssignment = issue.assignments[currentIdx + 1];
    const nextDept = await Department.findById(nextAssignment.departmentId);

    nextAssignment.status = "in_progress";
    nextAssignment.assignedTo = nextDept?.supervisor || null;

    issue.status = "in_progress";
    issue.events.push({
      type: "assigned",
      byUser: null,
      notes: `Moved to next department: ${nextDept?.name || "Unknown"}`,
    });
  } else {
    // ✅ no more departments → fully resolved
    issue.status = "resolved";
    issue.events.push({
      type: "status_change",
      byUser: null,
      notes: "Issue resolved after all departments completed",
    });
  }

  await issue.save();

  const updatedIssue = await Issues.findById(issue._id)
    .populate("assignments.departmentId", "name")
    .populate("assignments.assignedTo", "name email uid")
    .populate("userId", "name email uid");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedIssue, "Issue progress updated"));
});

// ✅ Reject Issue (only current dept supervisor can reject)
const rejectIssue = asyncHandler(async (req, res) => {
  const { issueId } = req.params;
  const { supervisorUid, reason } = req.body; // ✅ supervisor uid + optional reason

  // Find supervisor
  const supervisor = await User.findOne({ uid: supervisorUid });
  if (!supervisor) {
    throw new ApiError(404, "Supervisor not found");
  }

  const issue = await Issues.findById(issueId);
  if (!issue) {
    throw new ApiError(404, "Issue not found");
  }

  // Get current active assignment (pending or in_progress)
  const currentAssignment = issue.assignments.find(
    (a) => a.status === "pending" || a.status === "in_progress"
  );
  if (!currentAssignment) {
    throw new ApiError(400, "No active assignment to reject for this issue");
  }

  // Verify supervisor belongs to current department
  const department = await Department.findById(currentAssignment.departmentId);
  if (!department) {
    throw new ApiError(404, "Department not found");
  }

  if (!department.supervisor.equals(supervisor._id)) {
    throw new ApiError(
      403,
      "Supervisor does not belong to the current department"
    );
  }

  // ✅ Mark the entire issue rejected
  issue.status = "rejected";

  // ✅ Update all assignments → "no_action"
  issue.assignments = issue.assignments.map((a) => ({
    ...a.toObject(),
    status: "no_action",
    completedAt: new Date(),
  }));

  // ✅ Log rejection event
  issue.events.push({
    type: "status_change",
    byUser: supervisor._id,
    notes: `Issue rejected by department: ${department.name}. Reason: ${
      reason || "Not specified"
    }`,
  });

  await issue.save();

  return res
    .status(200)
    .json(new ApiResponse(200, issue, "Issue rejected by supervisor"));
});

//---------------------------------- User Interaction Controllers ---------------------------------------------- //

const getIssueById = asyncHandler(async (req, res) => {
  const { id } = req.params;

  const issue = await Issues.findById(id)
    .populate("userId", "name email uid")
    .populate("assignments.departmentId", "name")
    .populate("assignments.assignedTo", "name email uid")
    .populate("upvotes", "name email uid");

  if (!issue) throw new ApiError(404, "Issue not found");

  return res.status(200).json(new ApiResponse(200, issue, "Issue fetched"));
});

const getUserIssues = asyncHandler(async (req, res) => {
  const { uid } = req.params;

  const user = await User.findOne({ uid });
  if (!user) throw new ApiError(404, "User not found");

  const issues = await Issues.find({ userId: user._id })
    .populate("assignments.departmentId", "name")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new ApiResponse(200, issues, "User issues fetched"));
});

const toggleUpvoteIssue = asyncHandler(async (req, res) => {
  const { issueId } = req.params;
  const { uid } = req.body; // User UID

  const user = await User.findOne({ uid });
  if (!user) throw new ApiError(404, "User not found");

  const issue = await Issues.findById(issueId);
  if (!issue) throw new ApiError(404, "Issue not found");

  const alreadyUpvoted = issue.upvotes.includes(user._id);

  if (alreadyUpvoted) {
    issue.upvotes.pull(user._id);
  } else {
    issue.upvotes.push(user._id);
  }

  await issue.save();

  const updatedIssue = await Issues.findById(issueId)
    .populate("upvotes", "name email uid")
    .populate("userId", "name email uid");

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedIssue,
        alreadyUpvoted ? "Upvote removed" : "Upvoted successfully"
      )
    );
});

const getUpvotedIssues = asyncHandler(async (req, res) => {
  const { uid } = req.params;

  const user = await User.findOne({ uid });
  if (!user) throw new ApiError(404, "User not found");

  const issues = await Issues.find({ upvotes: user._id })
    .populate("userId", "name email uid")
    .populate("assignments.departmentId", "name")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new ApiResponse(200, issues, "Upvoted issues fetched"));
});

//---------------------------------- Admin / Department Supervisor Controllers ---------------------------------------------- //




export {
  createIssue,
  acceptIssue,
  completeIssueStep,
  rejectIssue,
  getIssueById,
  getUserIssues,
  toggleUpvoteIssue,
  getUpvotedIssues,


};
