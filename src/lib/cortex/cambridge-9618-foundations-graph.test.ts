import { describe, expect, it } from "vitest";
import { CAMBRIDGE_9618_FOUNDATIONS_GRAPH } from "./cambridge-9618-foundations-graph";
import { retrieveCortexKnowledge } from "./knowledge-graph";

describe("Cambridge 9618 graph slice",()=>{
 it("uses unique nodes and valid verified official-source edges",()=>{
  const graph=CAMBRIDGE_9618_FOUNDATIONS_GRAPH;
  const ids=new Set(graph.nodes.map(n=>n.conceptId));
  expect(ids.size).toBe(graph.nodes.length);
  expect(graph.edges.every(e=>ids.has(e.fromConceptId)&&ids.has(e.toConceptId)&&e.status==="verified"&&e.sourceType==="official_curriculum")).toBe(true);
 });
 it("does not assert prerequisite relationships without evidence",()=>{
  expect(CAMBRIDGE_9618_FOUNDATIONS_GRAPH.edges.some(e=>e.relation==="prerequisite_of")).toBe(false);
 });
 it("retrieves syllabus hierarchy from parent seed",()=>{
  const result=retrieveCortexKnowledge(CAMBRIDGE_9618_FOUNDATIONS_GRAPH,{seedConceptIds:["cambridge.9618.2027-2029.data-representation"],intent:"hierarchy"});
  expect(result.nodes.map(n=>n.conceptId)).toContain("cambridge.9618.2027-2029.binary-number-systems");
  expect(result.nodes.map(n=>n.conceptId)).toContain("cambridge.9618.2027-2029.character-representation");
 });
 it("excludes non-verified nodes by default",()=>{
  const graph={...CAMBRIDGE_9618_FOUNDATIONS_GRAPH,nodes:[...CAMBRIDGE_9618_FOUNDATIONS_GRAPH.nodes,{conceptId:"draft",label:"draft",domainId:"x",curriculumRefs:[],level:0,nodeType:"concept" as const,sourceRefs:[],version:1,status:"draft" as const}]};
  const result=retrieveCortexKnowledge(graph,{seedConceptIds:["draft"],intent:"all"});
  expect(result.nodes).toHaveLength(0);
 });
});
