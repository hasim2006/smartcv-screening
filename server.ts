import dotenv from "dotenv";
dotenv.config();
dotenv.config({ path: ".env.local", override: true });

import express from "express";
import path from "path";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer as createViteServer } from "vite";
import { db } from "./server/db.js";
import { isGeminiConfigured } from "./server/gemini.js";
import {
  activeJdSchema,
  createCandidateSchema,
  searchSchema,
  settingsUpdateSchema,
  updateStatusSchema,
} from "./server/validation.js";

function sendInternalError(res: express.Response, route: string, error: unknown) {
  const requestId = `req_${randomUUID()}`;
  console.error(`[${requestId}] ${route} failed:`, error);
  res.status(500).json({ error: "Something went wrong. Please try again.", requestId });
}

function requireMutatingAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const configuredToken = process.env.API_AUTH_TOKEN?.trim();
  if (!configuredToken) {
    return next();
  }
  const authHeader = req.headers.authorization || "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const a = Buffer.from(token, "utf8");
  const b = Buffer.from(configuredToken, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Unauthorized: valid API_AUTH_TOKEN bearer credential required." });
  }
  return next();
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Support large JSON payloads for base64 file transfers
  app.use(express.json({ limit: "20mb" }));

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      geminiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString()
    });
  });

  // Get active job description
  app.get("/api/active-jd", (req, res) => {
    try {
      res.json(db.getActiveJD());
    } catch (error) {
      sendInternalError(res, "GET /api/active-jd", error);
    }
  });

  // Set active job description
  app.post("/api/active-jd", requireMutatingAuth, async (req, res) => {
    try {
      const parsed = activeJdSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid job description payload", details: parsed.error.flatten().fieldErrors });
      }
      const jd = await db.setActiveJD(parsed.data.text);
      res.json(jd);
    } catch (error) {
      sendInternalError(res, "POST /api/active-jd", error);
    }
  });

  // Get all candidates
  app.get("/api/candidates", (req, res) => {
    try {
      res.json(db.getCandidates());
    } catch (error) {
      sendInternalError(res, "GET /api/candidates", error);
    }
  });

  // Upload/Create new candidate
  app.post("/api/candidates", requireMutatingAuth, (req, res) => {
    try {
      const parsed = createCandidateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid candidate payload", details: parsed.error.flatten().fieldErrors });
      }
      const { name, email, phone, rawText, fileName, fileSize, location, currentCompany, expectedSalary } = parsed.data;

      const candidate = db.addCandidate({
        name: name || fileName.replace(/\.[^/.]+$/, "").split(/[_\s-]+/).map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
        email: email || "",
        phone: phone || "",
        rawText,
        fileName,
        fileSize: fileSize || 0,
        uploadTime: new Date().toISOString(),
        experienceYears: 0,
        education: "Unknown",
        skills: [],
        projects: [],
        achievements: [],
        certifications: [],
        currentCompany: currentCompany || "",
        expectedSalary: expectedSalary || "Not Specified",
        location: location || "Remote"
      });

      res.status(201).json(candidate);
    } catch (error) {
      sendInternalError(res, "POST /api/candidates", error);
    }
  });

  // Delete candidate
  app.delete("/api/candidates/:id", requireMutatingAuth, (req, res) => {
    try {
      const { id } = req.params;
      const deleted = db.removeCandidate(id);
      if (deleted) {
        res.json({ success: true, message: "Candidate removed successfully" });
      } else {
        res.status(404).json({ error: "Candidate not found" });
      }
    } catch (error) {
      sendInternalError(res, "DELETE /api/candidates/:id", error);
    }
  });

  // Update candidate status (e.g. Applied, Screened, Shortlisted, Interview Scheduled, Rejected)
  app.post("/api/candidates/:id/status", requireMutatingAuth, (req, res) => {
    try {
      const { id } = req.params;
      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid status value", details: parsed.error.flatten().fieldErrors });
      }
      const updated = db.updateCandidateStatus(id, parsed.data.status);
      if (updated) {
        res.json({ success: true, candidate: db.getCandidateById(id) });
      } else {
        res.status(404).json({ error: "Candidate not found" });
      }
    } catch (error) {
      sendInternalError(res, "POST /api/candidates/:id/status", error);
    }
  });

  // Run matching screen for single candidate
  app.post("/api/screen/:id", requireMutatingAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const candidate = await db.screenCandidate(id);
      res.json(candidate);
    } catch (error) {
      sendInternalError(res, "POST /api/screen/:id", error);
    }
  });

  // Run screening for all pending candidates
  app.post("/api/screen-all", requireMutatingAuth, async (req, res) => {
    try {
      const results = await db.screenAllPending();
      res.json({ success: true, screenedCount: results.length, candidates: db.getCandidates() });
    } catch (error) {
      sendInternalError(res, "POST /api/screen-all", error);
    }
  });

  // Natural Language Search candidates
  app.post("/api/search", async (req, res) => {
    try {
      const parsed = searchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Search query must be a string" });
      }
      const matched = await db.searchCandidatesSemantic(parsed.data.query);
      res.json(matched);
    } catch (error) {
      sendInternalError(res, "POST /api/search", error);
    }
  });

  // Get general system settings
  app.get("/api/settings", (req, res) => {
    try {
      res.json(db.getSettings());
    } catch (error) {
      sendInternalError(res, "GET /api/settings", error);
    }
  });

  // Update settings
  app.post("/api/settings", requireMutatingAuth, (req, res) => {
    try {
      const parsed = settingsUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid settings payload", details: parsed.error.flatten().fieldErrors });
      }
      const { weights, ...rest } = parsed.data;
      const updated = db.updateSettings({
        ...rest,
        ...(weights ? { weights: { ...db.getSettings().weights, ...weights } } : {}),
      });
      res.json(updated);
    } catch (error) {
      sendInternalError(res, "POST /api/settings", error);
    }
  });

  // Get notifications
  app.get("/api/notifications", (req, res) => {
    try {
      res.json(db.getNotifications());
    } catch (error) {
      sendInternalError(res, "GET /api/notifications", error);
    }
  });

  // Mark all read
  app.post("/api/notifications/read", requireMutatingAuth, (req, res) => {
    try {
      db.markAllNotificationsAsRead();
      res.json({ success: true, notifications: db.getNotifications() });
    } catch (error) {
      sendInternalError(res, "POST /api/notifications/read", error);
    }
  });

  // Clear notifications
  app.delete("/api/notifications", requireMutatingAuth, (req, res) => {
    try {
      db.clearNotifications();
      res.json({ success: true, notifications: [] });
    } catch (error) {
      sendInternalError(res, "DELETE /api/notifications", error);
    }
  });

  // Get Home Dashboard aggregate stats
  app.get("/api/stats", (req, res) => {
    try {
      const candidates = db.getCandidates();
      const screened = candidates.filter(c => c.screeningStatus === "completed");
      const shortlisted = candidates.filter(c => c.status === "Shortlisted" || c.status === "Interview Scheduled");
      const rejected = candidates.filter(c => c.status === "Rejected");
      const averageMatchScore = screened.length > 0
        ? Math.round(screened.reduce((acc, c) => acc + (c.scores?.overall || 0), 0) / screened.length)
        : 0;

      // Find top candidate
      let topCandName = "N/A";
      let maxScore = -1;
      screened.forEach(c => {
        if (c.scores && c.scores.overall > maxScore) {
          maxScore = c.scores.overall;
          topCandName = `${c.name} (${maxScore}%)`;
        }
      });

      // Processing Status
      const processingCount = candidates.filter(c => c.screeningStatus === "processing").length;
      const pendingCount = candidates.filter(c => c.screeningStatus === "pending").length;
      let processingStatus = "Idle";
      if (processingCount > 0) {
        processingStatus = `Analyzing (${processingCount})`;
      } else if (pendingCount > 0) {
        processingStatus = `${pendingCount} Resumes Pending`;
      } else if (candidates.length > 0) {
        processingStatus = "Up to Date";
      }

      res.json({
        totalCandidates: candidates.length,
        shortlisted: shortlisted.length,
        rejected: rejected.length,
        averageMatchScore,
        topCandidate: topCandName,
        processingStatus
      });
    } catch (error) {
      sendInternalError(res, "GET /api/stats", error);
    }
  });

  // Get detailed analytical metrics
  app.get("/api/analytics", (req, res) => {
    try {
      const candidates = db.getCandidates();
      const completed = candidates.filter(c => c.screeningStatus === "completed");

      // 1. Skill Distribution count
      const skillCounts: { [key: string]: number } = {};
      completed.forEach(c => {
        c.skills.forEach(s => {
          const norm = s.trim();
          skillCounts[norm] = (skillCounts[norm] || 0) + 1;
        });
      });
      const topSkills = Object.entries(skillCounts)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 8);

      // 2. Experience distributions
      const experienceDist = [
        { range: "0-2 Yrs", count: 0 },
        { range: "3-5 Yrs", count: 0 },
        { range: "6-8 Yrs", count: 0 },
        { range: "9+ Yrs", count: 0 }
      ];
      completed.forEach(c => {
        if (c.experienceYears <= 2) experienceDist[0].count++;
        else if (c.experienceYears <= 5) experienceDist[1].count++;
        else if (c.experienceYears <= 8) experienceDist[2].count++;
        else experienceDist[3].count++;
      });

      // 3. Education levels count
      const eduCounts: { [key: string]: number } = {};
      completed.forEach(c => {
        const edu = c.education.toLowerCase();
        let cat = "Other";
        if (edu.includes("bachelor") || edu.includes("b.s.") || edu.includes("b.a.")) cat = "Bachelor's";
        else if (edu.includes("master") || edu.includes("m.s.") || edu.includes("m.b.a.")) cat = "Master's";
        else if (edu.includes("ph.d") || edu.includes("doctor")) cat = "Ph.D.";
        else if (edu.includes("associate") || edu.includes("a.s.")) cat = "Associate";
        eduCounts[cat] = (eduCounts[cat] || 0) + 1;
      });
      const educationDist = Object.entries(eduCounts).map(([name, value]) => ({ name, value }));

      // 4. Hiring Funnel
      const funnel = [
        { stage: "Applied", count: candidates.length },
        { stage: "Screened", count: completed.length },
        { stage: "Shortlisted", count: candidates.filter(c => c.status === "Shortlisted" || c.status === "Interview Scheduled").length },
        { stage: "Interviews", count: candidates.filter(c => c.status === "Interview Scheduled").length },
        { stage: "Rejected", count: candidates.filter(c => c.status === "Rejected").length }
      ];

      // 5. Match Score Ranges
      const scoreDist = [
        { range: "90-100 (Excellent)", count: 0 },
        { range: "80-89 (Strong)", count: 0 },
        { range: "60-79 (Moderate)", count: 0 },
        { range: "45-59 (Weak)", count: 0 },
        { range: "0-44 (Reject)", count: 0 }
      ];
      completed.forEach(c => {
        const s = c.scores?.overall || 0;
        if (s >= 90) scoreDist[0].count++;
        else if (s >= 80) scoreDist[1].count++;
        else if (s >= 60) scoreDist[2].count++;
        else if (s >= 45) scoreDist[3].count++;
        else scoreDist[4].count++;
      });

      res.json({
        topSkills,
        experienceDist,
        educationDist,
        funnel,
        scoreDist,
        totalScreened: completed.length
      });
    } catch (error) {
      sendInternalError(res, "GET /api/analytics", error);
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
