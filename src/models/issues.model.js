import mongoose, { Schema } from "mongoose";

const eventSchema = new Schema({
  type: {
    type: String,
    enum: ["submitted", "assigned", "status_change", "comment"],
    required: true,
  },
  byUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  notes: String,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// 🔑 Assignment schema for multiple departments
const assignmentSchema = new Schema(
  {
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      required: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User", // Supervisor of department
    },
    status: {
      type: String,
      enum: ["pending", "waiting", "in_progress", "completed", "no_action"],
      default: "pending",
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: Date,
  },
  { _id: false }
);

const issueSchema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    category: {
      type: String,
      enum: ["pothole", "streetlight", "garbage", "other"],
      required: true,
    },
    title: String,
    description: String,
    summary: String,
    photoUrls: [String],

    location: {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
      },
      coordinates: {
        type: [Number], // [lng, lat]
        required: true,
      },
    },

    status: {
      type: String,
      enum: [
        "submitted",
        "acknowledged",
        "in_progress",
        "resolved",
        "rejected",
      ],
      default: "submitted",
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high"],
      default: "medium",
    },

    // 🔑 Multiple department workflow
    assignments: [assignmentSchema],

    upvotes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    upvoteCount: {
      type: Number,
      default: 0,
    },

    events: [eventSchema],
  },
  { timestamps: true }
);

// Geo index for nearby search
issueSchema.index({ location: "2dsphere" });
issueSchema.index({ userId: 1 });
issueSchema.index({ upvotes: 1 });

// Sync upvote count
issueSchema.pre("save", function (next) {
  this.upvoteCount = this.upvotes.length;
  next();
});

export const Issues = mongoose.model("Issue", issueSchema);
