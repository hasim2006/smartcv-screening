import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "smartcv-test-"));
process.env.SMARTCV_STORE_FILE = path.join(tempDir, "data-store.json");

const { db } = await import("../server/db.js");
const {
  createCandidateSchema,
  updateStatusSchema,
  activeJdSchema,
  settingsUpdateSchema,
} = await import("../server/validation.js");

after(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("SmartCV Screening Database & Pipeline", () => {
  it("loads seeded candidates and active job description", () => {
    const candidates = db.getCandidates();
    assert.ok(Array.isArray(candidates));
    assert.ok(candidates.length > 0);

    const activeJd = db.getActiveJD();
    assert.ok(activeJd === null || typeof activeJd.title === "string");
  });

  it("supports adding, updating status, and removing a candidate in isolated store", () => {
    const added = db.addCandidate({
      name: "Test Engineer",
      email: "test@example.com",
      phone: "9999999999",
      rawText: "Experienced TypeScript and React engineer with Node.js skills.",
      fileName: "test_engineer.pdf",
      fileSize: 1024,
      uploadTime: new Date().toISOString(),
      experienceYears: 3,
      education: "B.Tech CSE",
      skills: ["TypeScript", "React", "Node.js"],
      projects: [],
      achievements: [],
      certifications: [],
      currentCompany: "Acme",
      expectedSalary: "Not Specified",
      location: "Bengaluru",
    });

    assert.ok(added.id);
    assert.equal(added.name, "Test Engineer");

    const updated = db.updateCandidateStatus(added.id, "Shortlisted");
    assert.equal(updated, true);
    assert.equal(db.getCandidateById(added.id)?.status, "Shortlisted");

    const removed = db.removeCandidate(added.id);
    assert.equal(removed, true);
    assert.equal(db.getCandidateById(added.id), undefined);
  });
});

describe("SmartCV API Validation Schemas", () => {
  it("rejects empty JD, invalid candidate status, and invalid email", () => {
    assert.equal(activeJdSchema.safeParse({ text: "short" }).success, false);
    assert.equal(updateStatusSchema.safeParse({ status: "ArbitraryState" }).success, false);
    assert.equal(
      createCandidateSchema.safeParse({
        fileName: "cv.pdf",
        rawText: "Valid resume text content over 10 chars",
        email: "not-an-email",
      }).success,
      false
    );
  });

  it("accepts valid candidate and status payloads", () => {
    assert.equal(updateStatusSchema.safeParse({ status: "Shortlisted" }).success, true);
    assert.equal(
      createCandidateSchema.safeParse({
        fileName: "cv.pdf",
        rawText: "Experienced backend engineer with FastAPI and Redis.",
        email: "dev@example.com",
      }).success,
      true
    );
  });

  it("rejects out-of-range threshold and unknown fields in settingsUpdateSchema", () => {
    assert.equal(settingsUpdateSchema.safeParse({ shortlistThreshold: 150 }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({ weights: { skills: -5 } }).success, false);
    assert.equal(settingsUpdateSchema.safeParse({ unknownProp: "inject" }).success, false);
    assert.equal(
      settingsUpdateSchema.safeParse({
        shortlistThreshold: 75,
        weights: { skills: 40, experience: 20 },
        notificationsEnabled: true,
      }).success,
      true
    );
  });
});
