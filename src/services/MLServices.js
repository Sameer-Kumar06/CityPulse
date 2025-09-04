import { asyncHandler } from "../utils/asyncHandler.js";
import { Department } from "../models/department.model.js";
const getPriorityScore = () => {
  return 0.5;
};

const getSummary = (description) => {
  return "Summary generated";
};

const verifyDepartmentsWithML = async (description, dpts) => {
  const predictedDeptNames = ["PWD", "Water", "Electricity"];

  const departments = await Department.find({
    name: { $in: predictedDeptNames },
  });

  if (!departments.length) {
    throw new Error("No matching departments found for ML prediction");
  }

  const orderedDepartments = predictedDeptNames
    .map((name) => departments.find((dept) => dept.name === name))
    .filter(Boolean)
    .map((dept) => dept._id);

  return orderedDepartments;
};

export { getPriorityScore, getSummary, verifyDepartmentsWithML };
