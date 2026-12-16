import { Schema } from "mongoose";

const academicInformationSchema = new Schema(
  {
    student_id: {
      type: String,
    },
    campus: {
      type: String,
      enum: ["Boac", "Gasan", "Sta. Cruz", "Torrijos"],
    },

    college: {
      type: String,
      enum: [
        "Graduate School",
        "College of Agriculture",
        "College of Allied Health Sciences",
        "College of Arts and Social Sciences",
        "College of Business and Accountancy",
        "College of Criminal Justice Education",
        "College of Education",
        "College of Engineering",
        "College of Environmental Studies",
        "College of Fisheries and Aquatic Sciences",
        "College of Governance",
        "College of Industrial Technology",
        "College of Information and Computing Sciences",
        "Laboratory School",
      ],
    },
    course: {
      type: String,
    },

    year_level: {
      type: String,
    },
    isScholar: {
      type: String,
    },
    /* Recorded by the VPAA office (Student Status Records). Per term, like
       isScholar; "" means not recorded. */
    scholarship_name: {
      type: String,
      enum: ["", "CHED", "TES", "LGU", "Private", "Others"],
    },
    isWorkingStudent: {
      type: String,
      enum: ["", "Yes", "No"],
    },
    enrollment_status: {
      type: String,
      enum: ["", "Regular", "Irregular"],
    },
    /* Holds across terms: the VPAA sets it on the profile and on every term. */
    isFirstGen: {
      type: String,
      enum: ["", "Yes", "No"],
    },
  },
  { _id: false },
);

export default academicInformationSchema;
