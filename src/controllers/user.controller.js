import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { User } from "../models/user.model.js";
import { Issues } from "../models/issues.model.js";

const createUser = asyncHandler(async (req, res, next) => {
  const { uid, name, email, phone, profilePicture, role, departmentId } =
    req.body;

  if (!uid || !name || !email || !phone) {
    throw new ApiError(400, "Missing required fields");
  }

  const existingUser = await User.findOne({
    $or: [{ uid }, { email }, { phone }],
  });
  if (existingUser) {
    throw new ApiError(400, "User already exists");
  }

  const user = await User.create({
    uid,
    name,
    email,
    phone,
    profilePicture,
    role,
    departmentId,
  });

  const createdUser = await User.findById(user._id).select("-__v");

  return res
    .status(201)
    .json(new ApiResponse(201, createdUser, "User registered successfully"));
});

const updateUser = asyncHandler(async (req, res) => {
  const { uid } = req.params;
  const { name, email, phone, profilePicture, role, departmentId } = req.body;

  const user = await User.findOne({ uid });
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  // Role validation
  if (role === "supervisor" && !departmentId) {
    throw new ApiError(400, "Supervisor must be assigned a department");
  }

  if (role !== "supervisor") {
    req.body.departmentId = undefined;
  }

  const updatedUser = await User.findOneAndUpdate({ uid }, req.body, {
    new: true,
    runValidators: true,
  }).select("-__v");

  return res
    .status(200)
    .json(new ApiResponse(200, updatedUser, "User updated successfully"));
});

const getUserByUid = asyncHandler(async (req, res) => {
  const { uid } = req.params;

  const user = await User.findOne({ uid }).select("-__v");
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "User fetched successfully"));
});

const updateLocation = asyncHandler(async (req, res) => {
  const { uid } = req.params;
  const { latitude, longitude } = req.body;

  if (latitude == null || longitude == null) {
    throw new ApiError(400, "Latitude and longitude are required");
  }

  const user = await User.findOneAndUpdate(
    { uid },
    { location: { type: "Point", coordinates: [longitude, latitude] } },
    { new: true }
  ).select("-__v");

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, user, "Location updated successfully"));
});

const deleteUser = asyncHandler(async (req, res) => {
  const { uid } = req.params;

  const user = await User.findOneAndDelete({ uid });
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return res
    .status(200)
    .json(new ApiResponse(200, {}, "User deleted successfully"));
});

const getUserIssues = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  // Check if user exists
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const issues = await Issues.find({ userId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(parseInt(limit));

  const total = await Issues.countDocuments({ userId });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        issues,
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
      "User issues fetched successfully"
    )
  );
});

const getUserUpvotes = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  // Check if user exists
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const issues = await Issues.find({ upvotes: userId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(parseInt(limit));

  const total = await Issues.countDocuments({ upvotes: userId });

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        issues,
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(total / limit),
      },
      "User upvoted issues fetched successfully"
    )
  );
});

export {
  createUser,
  updateUser,
  getUserByUid,
  updateLocation,
  deleteUser,
  getUserIssues,
  getUserUpvotes,
};
