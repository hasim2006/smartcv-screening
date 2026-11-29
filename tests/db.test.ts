import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { db } from "../server/db.js";

describe("SmartCV Screening Database & Pipeline", () => {
  it("loads seeded candidates and active job description", () => {
    const candidates = db.getCandidates();
    assert.ok(Array.isArray(candidates));
    assert.ok(candidates.length > 0);

    const activeJd = db.getActiveJD();
    assert.ok(activeJd === null || typeof activeJd.title === "string");
  });

  it("supports adding, updating status, and removing a candidate", () => {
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
