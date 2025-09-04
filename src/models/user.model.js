import mongoose, { Schema } from "mongoose";

const userSchema = new Schema(
  {
    uid: {
      type: String,
      required: true,
      unique: true,
    },
    name: String,
    email: {
      type: String,
      required: true,
      unique: true,
    },
    phone: {
      type: String,
      required: true,
      unique: true,
    },
    profilePicture: String,
    role: {
      type: String,
      enum: ["citizen", "admin", "supervisor"],
      default: "citizen",
    },

    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
      validate: {
        validator: function (value) {
          // Only required if role = supervisor
          if (this.role === "supervisor") return value != null;
          return true;
        },
        message: "Supervisors must belong to a department",
      },
    },

    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },
      coordinates: {
        type: [Number],
        default: [0, 0],
      }, // [lng, lat]
    },
  },
  { timestamps: true }
);

userSchema.index({ location: "2dsphere" });

export const User = mongoose.model("User", userSchema);
