import { z } from "zod";

export const activeJdSchema = z.object({
  text: z.string().trim().min(10, "Job description must be at least 10 characters").max(50000),
});

export const createCandidateSchema = z.object({
  name: z.string().trim().max(150).optional(),
  email: z.string().trim().email("Invalid email").or(z.literal("")).optional(),
  phone: z.string().trim().max(40).optional(),
  rawText: z.string().trim().min(10, "Resume text or PDF data is required").max(15000000),
  fileName: z.string().trim().min(1, "fileName is required").max(255),
  fileSize: z.number().nonnegative().optional(),
  location: z.string().trim().max(150).optional(),
  currentCompany: z.string().trim().max(150).optional(),
  expectedSalary: z.string().trim().max(100).optional(),
});

export const updateStatusSchema = z.object({
  status: z.enum(["Applied", "Screened", "Shortlisted", "Interview Scheduled", "Rejected"]),
});

export const searchSchema = z.object({
  query: z.string().trim().max(500),
});

export const settingsUpdateSchema = z
  .object({
    weights: z
      .object({
        skills: z.number().min(0).max(100).optional(),
        experience: z.number().min(0).max(100).optional(),
        projects: z.number().min(0).max(100).optional(),
        education: z.number().min(0).max(100).optional(),
        certifications: z.number().min(0).max(100).optional(),
        keywords: z.number().min(0).max(100).optional(),
        semantic: z.number().min(0).max(100).optional(),
      })
      .strict()
      .optional(),
    shortlistThreshold: z.number().min(0).max(100).optional(),
    theme: z.enum(["dark-futuristic", "neon-matrix", "luxe-slate"]).optional(),
    notificationsEnabled: z.boolean().optional(),
    deepEvaluationEnabled: z.boolean().optional(),
    language: z.enum(["en", "es", "de", "fr"]).optional(),
    languagePreference: z.string().trim().min(2).max(30).optional(),
  })
  .strict();
