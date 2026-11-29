import { z } from "zod";

export const activeJdSchema = z.object({
  text: z.string().trim().min(10, "Job description text must be at least 10 characters").max(50000),
});

export const createCandidateSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().email("Invalid email format").or(z.literal("")).optional(),
  phone: z.string().trim().max(32).optional(),
  rawText: z.string().trim().min(10, "Resume text is required").max(100000),
  fileName: z.string().trim().min(1, "File name is required").max(255),
  fileSize: z.number().int().nonnegative().max(20 * 1024 * 1024).optional(),
  location: z.string().trim().max(120).optional(),
  currentCompany: z.string().trim().max(120).optional(),
  expectedSalary: z.string().trim().max(64).optional(),
});

export const updateStatusSchema = z.object({
  status: z.enum(["Applied", "Screened", "Shortlisted", "Interview Scheduled", "Rejected"]),
});

export const searchSchema = z.object({
  query: z.string().trim().max(500),
});
