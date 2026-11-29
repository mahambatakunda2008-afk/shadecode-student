import { describe, expect, it } from "vitest";
import { discoverCurriculumDocumentRevision } from "./document-revision";

describe("Cambridge official document revision discovery", () => {
  it.each([
    ["This is version 5, published November 2026", 5, "November 2026"],
    ["Version 2, published October 2026", 2, "October 2026"],
    ["VERSION 3, PUBLISHED October 2026", 3, "October 2026"],
  ])("extracts revision metadata from %s", (stamp, version, publication) => {
    expect(discoverCurriculumDocumentRevision(`Cover page\n${stamp}\nSyllabus content`)).toEqual({
      version,
      publication,
      evidence: stamp,
    });
  });

  it("handles line breaks between the revision and publication date", () => {
    expect(discoverCurriculumDocumentRevision("Version 4,\npublished March 2026")).toEqual({
      version: 4,
      publication: "March 2026",
      evidence: "Version 4, published March 2026",
    });
  });

  it("retains a version-only stamp without inventing a publication date", () => {
    expect(discoverCurriculumDocumentRevision("Version 7")).toEqual({
      version: 7,
      publication: null,
      evidence: "Version 7",
    });
  });

  it("does not discover a revision when no explicit version stamp exists", () => {
    expect(discoverCurriculumDocumentRevision("Cambridge International AS & A Level syllabus")).toBeNull();
  });

  it("limits discovery to the document front matter", () => {
    expect(discoverCurriculumDocumentRevision(`${"Cover page ".repeat(1_100)}\nVersion 9, published June 2026`)).toBeNull();
  });
});
