import type { CurriculumProvenance } from "../objective-first";

/**
 * Structured Cambridge Computer Science requirements.
 *
 * These are concise paraphrases of official syllabus requirements, not a copy
 * of the syllabus text. They are intentionally separate from the candidate
 * content hierarchy so Code Lab can distinguish "topic exists" from "learner
 * must demonstrate this capability".
 *
 * Status remains candidate/draft until every requirement is reconciled against
 * the exact syllabus version and linked to authoritative source sections.
 */
export interface CambridgeLearningRequirement {
  id: string;
  syllabusId: "cambridge-0478" | "cambridge-0984" | "cambridge-2210" | "cambridge-9618";
  version: "2026-2028" | "2027-2029";
  section: string;
  kind: "knowledge" | "understanding" | "skill" | "application" | "evaluation" | "practical";
  requirement: string;
  sourcePage?: number;
  status: "draft" | "verified";
}

export interface CambridgeAssessmentObjective {
  id: string;
  syllabusId: "cambridge-0478" | "cambridge-9618";
  statement: string;
  /** Single-route weighting (used by 0478); 9618 has distinct AS and A Level weightings. */
  weightingPercent?: number;
  asLevelWeightingPercent?: number;
  aLevelWeightingPercent?: number;
  status: "draft" | "verified";
}

export interface CambridgeExamRequirement {
  id: string;
  syllabusId: "cambridge-0478" | "cambridge-0984" | "cambridge-2210" | "cambridge-9618";
  requirement: string;
  status: "draft" | "verified";
}

const retrievedAt = "2026-11-29";

export const CAMBRIDGE_CS_PROVENANCE: CurriculumProvenance = {
  authority: "Cambridge International",
  sourceDocument: "Cambridge Computer Science syllabuses 0478/0984/2210 (2026-2028) and 9618 (2027-2029, version 3 October 2026; version 2 assessment clarification December 2025)",
  sourceUrl: "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf",
  retrievedAt,
  mappingStatus: "pending",
};

/** 0478/0984/2210 share the same teaching content; 0984 differs in grading. */
export const CAMBRIDGE_IGCSE_CS_REQUIREMENTS: CambridgeLearningRequirement[] = [
  { id: "0478-1.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.1", kind: "understanding", requirement: "Explain binary as the machine representation used for data and work with denary, binary and hexadecimal representations.", status: "draft" },
  { id: "0478-1.1-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.1", kind: "skill", requirement: "Convert between positive denary, binary and hexadecimal; perform 8-bit binary addition and reason about overflow.", status: "draft" },
  { id: "0478-1.1-r3", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.1", kind: "skill", requirement: "Perform logical binary shifts and represent positive and negative 8-bit integers using two's complement.", status: "draft" },
  { id: "0478-1.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.2", kind: "understanding", requirement: "Explain computer representation of text using character sets, sound using sampling, and images using pixels.", status: "draft" },
  { id: "0478-1.2-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.2", kind: "application", requirement: "Relate sample rate, sample resolution, image resolution and colour depth to quality and file size.", status: "draft" },
  { id: "0478-1.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.3", kind: "skill", requirement: "Use binary storage units and calculate image and sound file sizes using the syllabus measurement rules.", status: "draft" },
  { id: "0478-1.3-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "1.3", kind: "understanding", requirement: "Explain why compression is used and distinguish lossy from lossless approaches, including run-length encoding.", status: "draft" },
  { id: "0478-2.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "2.1", kind: "understanding", requirement: "Explain packet structure, packet switching and the roles of routing and packet reordering.", status: "draft" },
  { id: "0478-2.1-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "2.1", kind: "application", requirement: "Compare serial, parallel, simplex, half-duplex and full-duplex transmission and select an appropriate method for a scenario.", status: "draft" },
  { id: "0478-2.1-r3", syllabusId: "cambridge-0478", version: "2026-2028", section: "2.1", kind: "understanding", requirement: "Explain how USB is used as a data-transmission interface.", status: "draft" },
  { id: "0478-2.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "2.2", kind: "understanding", requirement: "Explain why transmission errors occur and how parity, checksum, echo check, check digits and ARQ detect or recover from errors.", status: "draft" },
  { id: "0478-2.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "2.3", kind: "understanding", requirement: "Explain the purpose of encryption and compare symmetric and asymmetric encryption in context.", status: "draft" },
  { id: "0478-3.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "3.1", kind: "understanding", requirement: "Describe CPU components and the fetch-decode-execute cycle, including registers, buses, clock and embedded processors.", status: "draft" },
  { id: "0478-3.1-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "3.1", kind: "application", requirement: "Explain how CPU performance is affected by clock speed, cache, cores and word length, and justify choices for scenarios.", status: "draft" },
  { id: "0478-3.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "3.2", kind: "understanding", requirement: "Explain how common input and output devices operate and select devices for suitable uses.", status: "draft" },
  { id: "0478-3.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "3.3", kind: "understanding", requirement: "Compare magnetic, optical and solid-state storage, and explain virtual memory and cloud storage at syllabus depth.", status: "draft" },
  { id: "0478-3.4-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "3.4", kind: "understanding", requirement: "Explain NICs, MAC addresses, IPv4/IPv6, static/dynamic IP addressing and router roles.", status: "draft" },
  { id: "0478-4.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "4.1", kind: "understanding", requirement: "Distinguish system software from application software and explain operating-system functions, including interrupt handling.", status: "draft" },
  { id: "0478-4.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "4.2", kind: "understanding", requirement: "Compare high-level and low-level languages, explain translators and identify the role of an IDE.", status: "draft" },
  { id: "0478-5.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "5.1", kind: "understanding", requirement: "Explain how internet communication uses DNS, IP, URLs, web browsers and web servers, and distinguish the internet from the World Wide Web.", status: "draft" },
  { id: "0478-5.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "5.2", kind: "understanding", requirement: "Explain digital currency, including blockchain concepts and the role of cryptography in transactions.", status: "draft" },
  { id: "0478-5.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "5.3", kind: "application", requirement: "Identify cyber-security threats and appropriate countermeasures, including malware, social engineering, authentication and firewalls.", status: "draft" },
  { id: "0478-6.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "6.1", kind: "application", requirement: "Explain automated systems using sensors, microprocessors and actuators and evaluate suitability for real-world scenarios.", status: "draft" },
  { id: "0478-6.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "6.2", kind: "understanding", requirement: "Explain robotics, robot characteristics and roles, including advantages and disadvantages.", status: "draft" },
  { id: "0478-6.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "6.3", kind: "understanding", requirement: "Explain AI characteristics and the syllabus-level operation of expert systems and machine learning.", status: "draft" },
  { id: "0478-7.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "7.1", kind: "skill", requirement: "Use abstraction, decomposition, algorithmic thinking, flowcharts and pseudocode to design solutions.", status: "draft" },
  { id: "0478-7.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "7.2", kind: "skill", requirement: "Trace and test algorithms, identify errors and refine algorithms using dry runs and test data.", status: "draft" },
  { id: "0478-7.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "7.3", kind: "skill", requirement: "Use validation and verification appropriately and explain why each check is needed.", status: "draft" },
  { id: "0478-8.1-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "8.1", kind: "skill", requirement: "Write, trace, test and debug programs using variables, constants, data types, operators, selection, iteration, procedures and functions.", status: "draft" },
  { id: "0478-8.1-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "8.1", kind: "practical", requirement: "Produce maintainable programs using meaningful identifiers, comments and appropriate decomposition.", status: "draft" },
  { id: "0478-8.2-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "8.2", kind: "skill", requirement: "Declare, traverse, read and write one-dimensional and two-dimensional arrays, including nested iteration.", status: "draft" },
  { id: "0478-8.3-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "8.3", kind: "practical", requirement: "Open, close, read and write files and use stored data in a program.", status: "draft" },
  { id: "0478-9-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "9", kind: "skill", requirement: "Design a single-table database, choose suitable basic data types and identify primary keys.", status: "draft" },
  { id: "0478-9-r2", syllabusId: "cambridge-0478", version: "2026-2028", section: "9", kind: "skill", requirement: "Read, complete and reason about the syllabus-limited SQL operations used to query a single table.", status: "draft" },
  { id: "0478-10-r1", syllabusId: "cambridge-0478", version: "2026-2028", section: "10", kind: "skill", requirement: "Use standard logic-gate symbols, construct truth tables and simplify or evaluate Boolean expressions at syllabus depth.", status: "draft" },
];

export const CAMBRIDGE_0984_CS_REQUIREMENTS = CAMBRIDGE_IGCSE_CS_REQUIREMENTS.map((r) => ({
  ...r,
  id: r.id.replace("0478", "0984"),
  syllabusId: "cambridge-0984" as const,
}));

export const CAMBRIDGE_2210_CS_REQUIREMENTS = CAMBRIDGE_IGCSE_CS_REQUIREMENTS.map((r) => ({
  ...r,
  id: r.id.replace("0478", "2210"),
  syllabusId: "cambridge-2210" as const,
}));

/** Detailed 9618 candidate requirements, paraphrased from the official 2027-2029 syllabus.
 * sourcePage values are Cambridge's printed page numbers (not zero-based PDF pages).
 * They deliberately remain draft until each requirement is reconciled against its exact
 * official syllabus wording and assessment guidance. The page-level extraction record
 * is indexed by physical PDF page, so printed page N is stored in extraction record N-1.
 */
const CAMBRIDGE_9618_SOURCE_PAGE_BY_SECTION: Record<string, number> = {
  "1.1": 14, "1.2": 15, "1.3": 15, "2.1": 16, "3.1": 17, "3.2": 18,
  "4.1": 19, "4.2": 20, "4.3": 22, "5.1": 23, "5.2": 23, "6.1": 24,
  "6.2": 24, "7.1": 25, "8.1": 25, "8.2": 26, "8.3": 26, "9.1": 27,
  "9.2": 27, "10.1": 28, "10.2": 28, "10.3": 28, "10.4": 29, "11.1": 29,
  "11.2": 29, "11.3": 30, "12.1": 30, "12.2": 30, "12.3": 31, "13.1": 32,
  "13.2": 32, "13.3": 33, "14.1": 33, "14.2": 33, "15.1": 34, "15.2": 34,
  "16.1": 35, "16.2": 35, "17.1": 36, "18.1": 36, "19.1": 37, "19.2": 37,
  "20.1": 38, "20.2": 38,
};

function aLevelRequirement(
  id: string,
  section: string,
  kind: CambridgeLearningRequirement["kind"],
  requirement: string,
): CambridgeLearningRequirement {
  return {
    id: `9618-${id}`,
    syllabusId: "cambridge-9618",
    version: "2027-2029",
    section,
    sourcePage: CAMBRIDGE_9618_SOURCE_PAGE_BY_SECTION[section],
    kind,
    requirement,
    status: "draft",
  };
}

export const CAMBRIDGE_9618_CS_REQUIREMENTS: CambridgeLearningRequirement[] = [
  aLevelRequirement("1.1-r1", "1.1", "skill", "Use binary, denary and hexadecimal number bases, BCD, and one’s- and two’s-complement representations; convert integer values between bases and representations; distinguish and use the binary prefixes kibi, mebi, gibi and tebi from the decimal prefixes kilo, mega, giga and tera."),
  aLevelRequirement("1.1-r2", "1.1", "skill", "Perform binary addition and subtraction with positive and negative values, identify overflow, and explain practical uses of BCD and hexadecimal."),
  aLevelRequirement("1.1-r3", "1.1", "understanding", "Explain how character data are represented internally in binary using ASCII, extended ASCII and Unicode; candidates are not expected to memorise particular character codes."),
  aLevelRequirement("1.2-r1", "1.2", "skill", "Explain bitmap encoding using pixels, file headers, image resolution, screen resolution and colour/bit depth; calculate estimated bitmap file sizes and explain how changing resolution or colour depth affects image quality and file size."),
  aLevelRequirement("1.2-r2", "1.2", "understanding", "Explain vector graphics using drawing objects, properties and drawing lists, and justify bitmap or vector representation for a task."),
  aLevelRequirement("1.2-r3", "1.2", "skill", "Explain how analogue sound is sampled and encoded as digital data; use sampling, sampling rate and sampling resolution terminology and explain how changing rate or resolution affects file size and accuracy."),
  aLevelRequirement("1.3-r1", "1.3", "understanding", "Explain why compression is used, distinguish lossy from lossless compression, and justify a suitable method for a context."),
  aLevelRequirement("1.3-r2", "1.3", "application", "Describe compression of text, bitmap, vector and sound data, including run-length encoding."),
  aLevelRequirement("2.1-r1", "2.1", "understanding", "Explain the purpose and benefits of networking devices; describe LAN and WAN characteristics; explain the roles of computers and subnetworks in client-server and peer-to-peer models, compare their benefits and drawbacks, and justify a suitable model; distinguish thin clients from thick clients."),
  aLevelRequirement("2.1-r2", "2.1", "application", "Explain bus, star, mesh and hybrid topologies, trace packet transmission through a topology, and justify a topology for a scenario."),
  aLevelRequirement("2.1-r3", "2.1", "understanding", "Explain public and private cloud computing and the benefits and drawbacks of cloud services; compare wired and wireless networking and describe copper cable, fibre-optic cable, radio waves including Wi-Fi, microwaves and satellites; explain Ethernet collision detection and avoidance using CSMA/CD; explain real-time and on-demand bit streaming and the importance of bit rate and broadband speed; distinguish the internet from the WWW."),
  aLevelRequirement("2.1-r4", "2.1", "knowledge", "Describe the purpose and operation of LAN hardware (switches, servers, NICs, WNICs, WAPs, cables, bridges and repeaters), routers, and internet access hardware and infrastructure (modems, PSTN, dedicated lines and cellular networks)."),
  aLevelRequirement("2.1-r5", "2.1", "application", "Explain IPv4 and IPv6 addressing, subnetting, public and private addresses, static and dynamic allocation, URLs and the role of DNS."),
  aLevelRequirement("3.1-r1", "3.1", "understanding", "Explain the need for input, output, primary memory and secondary (including removable) storage; explain embedded systems, including their benefits and drawbacks."),
  aLevelRequirement("3.1-r2", "3.1", "knowledge", "Describe the operation of laser and 3D printers, microphones, speakers, magnetic and solid-state storage, optical drives, touchscreens and VR headsets."),
  aLevelRequirement("3.1-r3", "3.1", "understanding", "Explain the use of buffers; compare RAM and ROM, including their uses in different devices and systems; compare SRAM and DRAM and justify their use in different devices; distinguish PROM, EPROM and EEPROM."),
  aLevelRequirement("3.1-r4", "3.1", "application", "Explain monitoring and control systems, distinguish monitoring from control, and explain the use of sensors (including temperature, pressure, infra-red and sound), actuators and feedback."),
  aLevelRequirement("3.2-r1", "3.2", "knowledge", "Recognise and explain NOT, AND, OR, NAND, NOR and XOR gate symbols and functions."),
  aLevelRequirement("3.2-r2", "3.2", "skill", "Construct truth tables for NOT, AND, OR, NAND, NOR and XOR gates; construct logic circuits from problem statements, Boolean expressions and truth tables; and construct truth tables and Boolean expressions from each of those representations. All gates other than NOT have two inputs."),
  aLevelRequirement("4.1-r1", "4.1", "understanding", "Explain the Von Neumann model, stored-program concept, general-purpose registers and the roles of PC, MDR, MAR, ACC, IX, CIR and status register."),
  aLevelRequirement("4.1-r2", "4.1", "understanding", "Explain the ALU, control unit, system clock, immediate access store and address, data and control buses."),
  aLevelRequirement("4.1-r3", "4.1", "application", "Explain how processor type and core count, bus width, clock speed and cache affect performance, and identify USB, HDMI and VGA ports."),
  aLevelRequirement("4.1-r4", "4.1", "skill", "Describe and trace the fetch-execute cycle using register-transfer notation, and explain interrupt causes, detection, service routines and handling."),
  aLevelRequirement("4.2-r1", "4.2", "understanding", "Explain the relationship between assembly language and machine code and describe the two-pass assembly process."),
  aLevelRequirement("4.2-r2", "4.2", "skill", "Trace simple assembly programs and interpret data movement, input/output, arithmetic, conditional, unconditional and comparison instructions."),
  aLevelRequirement("4.2-r3", "4.2", "skill", "Use immediate, direct, indirect, indexed and relative addressing modes when interpreting assembly instructions."),
  aLevelRequirement("4.3-r1", "4.3", "skill", "Perform logical, arithmetic and cyclic binary shifts to the left and right and explain their effects."),
  aLevelRequirement("4.3-r2", "4.3", "application", "Use bitwise AND, OR and XOR and bit masks to test or set bits in a device-control context."),
  aLevelRequirement("5.1-r1", "5.1", "understanding", "Explain why an operating system is required and how it manages memory, files, security, hardware input/output and processes."),
  aLevelRequirement("5.1-r2", "5.1", "knowledge", "Explain the purposes of OS utility software, including disk formatting, virus checking, defragmentation, disk-content analysis and repair, file compression and backup; explain how program libraries and DLL files support software development and benefit developers."),
  aLevelRequirement("5.2-r1", "5.2", "understanding", "Explain the roles of assemblers, compilers and interpreters, compare their benefits and limitations, and recognise hybrid translation such as Java."),
  aLevelRequirement("5.2-r2", "5.2", "knowledge", "Describe IDE features for coding (context-sensitive prompts), initial error detection (dynamic syntax checks), presentation (prettyprint and expanding/collapsing code blocks) and debugging (single stepping, breakpoints, variable and expression inspection, and report windows)."),
  aLevelRequirement("6.1-r1", "6.1", "understanding", "Distinguish data security, privacy and integrity and explain why both data and computer systems need protection."),
  aLevelRequirement("6.1-r2", "6.1", "application", "Explain security threats to computer systems and data, including malware (viruses and spyware), hackers, phishing and pharming; describe protective measures including user accounts, passwords, authentication, digital signatures, biometrics, firewalls, anti-virus and anti-spyware software, encryption and access rights."),
  aLevelRequirement("6.2-r1", "6.2", "skill", "Select and use validation checks including range, format, length, presence, existence, limit and check-digit checks."),
  aLevelRequirement("6.2-r2", "6.2", "skill", "Explain and use verification methods including visual checking, double entry, byte and block parity, and checksums."),
  aLevelRequirement("7.1-r1", "7.1", "understanding", "Explain professional computing ethics, the role of bodies such as BCS and IEEE, and the consequences of ethical and unethical decisions."),
  aLevelRequirement("7.1-r2", "7.1", "understanding", "Explain why copyright legislation exists; understand software licensing types and justify a licence for a situation, including Free Software Foundation and Open Source Initiative licences, shareware and commercial software."),
  aLevelRequirement("7.1-r3", "7.1", "evaluation", "Discuss applications and social, economic and environmental impacts of artificial intelligence."),
  aLevelRequirement("8.1-r1", "8.1", "understanding", "Explain limitations of file-based storage and retrieval and how relational databases address them."),
  aLevelRequirement("8.1-r2", "8.1", "skill", "Use relational terminology and entity-relationship diagrams, including keys, relationships, referential integrity and indexing."),
  aLevelRequirement("8.1-r3", "8.1", "skill", "Normalise database designs to 1NF, 2NF and 3NF, identify violations and produce a suitable normalised design."),
  aLevelRequirement("8.2-r1", "8.2", "understanding", "Explain DBMS functions including data dictionaries, data modelling, logical schemas, integrity, security, backup, access rights, developer interfaces and query processors."),
  aLevelRequirement("8.3-r1", "8.3", "understanding", "Distinguish DDL from DML and explain SQL as the standard language used to define and manipulate relational databases."),
  aLevelRequirement("8.3-r2", "8.3", "skill", "Understand given SQL DDL and write the syllabus subset to CREATE DATABASE and CREATE TABLE; define CHARACTER, VARCHAR(n), BOOLEAN, INTEGER, REAL, DATE and TIME attributes; ALTER TABLE; and add primary and foreign keys using the prescribed REFERENCES form."),
  aLevelRequirement("8.3-r3", "8.3", "skill", "Write SQL DML scripts to query or modify data in at most two tables using SELECT, FROM, WHERE, ORDER BY, GROUP BY and INNER JOIN; use SUM, COUNT and AVG; and maintain data using INSERT INTO, DELETE FROM and UPDATE."),
  aLevelRequirement("9.1-r1", "9.1", "understanding", "Explain abstraction, why it is useful and how to construct an abstract model that retains essential system details."),
  aLevelRequirement("9.1-r2", "9.1", "skill", "Decompose a problem into smaller sub-problems and identify suitable modules, procedures and functions."),
  aLevelRequirement("9.2-r1", "9.2", "understanding", "Explain algorithms as defined problem-solving steps and select suitable identifiers for data, recording them in an identifier table."),
  aLevelRequirement("9.2-r2", "9.2", "skill", "Write pseudocode using input, processing, output, sequence, selection and iteration."),
  aLevelRequirement("9.2-r3", "9.2", "skill", "Document algorithms using structured English, flowcharts and pseudocode; translate from structured English to flowcharts or pseudocode and from flowcharts to pseudocode; use stepwise refinement and logic statements to develop solutions."),
  aLevelRequirement("10.1-r1", "10.1", "application", "Select suitable INTEGER, REAL, CHAR, STRING, BOOLEAN and DATE data types for a problem."),
  aLevelRequirement("10.1-r2", "10.1", "skill", "Define, read and write record structures that group fields of different data types under one identifier."),
  aLevelRequirement("10.2-r1", "10.2", "understanding", "Use array terminology including index and upper and lower bounds, and choose suitable one-dimensional or two-dimensional arrays."),
  aLevelRequirement("10.2-r2", "10.2", "skill", "Write pseudocode to declare, traverse and process one-dimensional and two-dimensional arrays using bubble sort and linear search."),
  aLevelRequirement("10.3-r1", "10.3", "skill", "Explain why files are needed and write pseudocode to handle text files containing one or more lines."),
  aLevelRequirement("10.4-r1", "10.4", "understanding", "Explain an abstract data type as data plus operations, and describe stacks, queues and linked lists and suitable use cases."),
  aLevelRequirement("10.4-r2", "10.4", "skill", "Add, edit and delete data in stacks, queues and linked lists, and describe how each structure can be implemented using arrays; pseudocode for these structures is not required."),
  aLevelRequirement("11.1-r1", "11.1", "skill", "Convert a flowchart or structured-English design into pseudocode and write declarations, initialisation, assignment, expressions, input and output."),
  aLevelRequirement("11.1-r2", "11.1", "application", "Use built-in functions and supplied library routines appropriately, including supplied string-manipulation functions."),
  aLevelRequirement("11.2-r1", "11.2", "skill", "Write pseudocode using IF/ELSE and nested selection, CASE, count-controlled loops, pre-condition loops and post-condition loops."),
  aLevelRequirement("11.2-r2", "11.2", "evaluation", "Choose and justify the most suitable selection or loop construct for a problem."),
  aLevelRequirement("11.3-r1", "11.3", "skill", "Define and use procedures and functions, including headers, interfaces, parameters, arguments and return values."),
  aLevelRequirement("11.3-r2", "11.3", "understanding", "Explain when to use procedures or functions and distinguish parameters passed by value from parameters passed by reference."),
  aLevelRequirement("12.1-r1", "12.1", "understanding", "Explain the purpose, stages, benefits and limitations of waterfall, iterative and rapid application development life cycles."),
  aLevelRequirement("12.1-r2", "12.1", "understanding", "Explain analysis, design, coding, testing and maintenance within the program development life cycle."),
  aLevelRequirement("12.2-r1", "12.2", "skill", "Construct and interpret structure charts to decompose problems, show module relationships and express parameters; derive equivalent pseudocode."),
  aLevelRequirement("12.2-r2", "12.2", "understanding", "Explain how state-transition diagrams document the behaviour of an algorithm."),
  aLevelRequirement("12.3-r1", "12.3", "skill", "Identify, locate and correct syntax, logic and run-time errors and explain methods of exposing or avoiding faults."),
  aLevelRequirement("12.3-r2", "12.3", "skill", "Select suitable testing methods and data for dry runs, walkthroughs, white-box, black-box, integration, alpha, beta, acceptance and stub testing; choose normal, abnormal and extreme/boundary test data for a test plan."),
  aLevelRequirement("12.3-r3", "12.3", "application", "Explain test strategies, test plans and corrective, adaptive and perfective maintenance, and amend existing programs to improve functionality."),
  aLevelRequirement("13.1-r1", "13.1", "skill", "Define and use non-composite user-defined types such as enumerated and pointer types and composite types such as sets, records and classes/objects."),
  aLevelRequirement("13.1-r2", "13.1", "application", "Choose and design an appropriate user-defined data type for a given problem."),
  aLevelRequirement("13.2-r1", "13.2", "understanding", "Compare serial, sequential and random file organisation and select suitable file organisation and access methods."),
  aLevelRequirement("13.2-r2", "13.2", "skill", "Use sequential access for serial and sequential files, direct access for sequential and random files, and describe and use hashing algorithms to read from and write data to random or sequential files."),
  aLevelRequirement("13.3-r1", "13.3", "skill", "Describe binary floating-point format, use two’s-complement form, convert between binary floating-point and denary, normalise values, and explain why normalisation is used and how changing mantissa/exponent bit allocation affects representation."),
  aLevelRequirement("13.3-r2", "13.3", "understanding", "Explain how binary floating-point approximates some real numbers and how this can cause rounding errors, overflow and underflow."),
  aLevelRequirement("14.1-r1", "14.1", "understanding", "Explain why protocols are essential, how protocol implementation forms a functional stack, and the purpose of the four TCP/IP layers (Application, Transport, Internet and Link) when a message passes between internet hosts."),
  aLevelRequirement("14.1-r2", "14.1", "knowledge", "Explain the purposes of HTTP, FTP, POP3, IMAP, SMTP and BitTorrent, including BitTorrent’s peer-to-peer file-sharing role."),
  aLevelRequirement("14.2-r1", "14.2", "evaluation", "Compare circuit switching and packet switching, including their operation, advantages, limitations and suitable applications."),
  aLevelRequirement("14.2-r2", "14.2", "application", "Explain how routers forward packets across networks, including the internet."),
  aLevelRequirement("15.1-r1", "15.1", "understanding", "Compare RISC and CISC processors, including interrupt handling, pipelining and register use in RISC processors."),
  aLevelRequirement("15.1-r2", "15.1", "understanding", "Explain SISD, SIMD, MISD and MIMD architectures, the characteristics of massively parallel computers, and the concept, example roles, benefits and limitations of virtual machines."),
  aLevelRequirement("15.2-r1", "15.2", "skill", "Construct truth tables for circuits containing half adders and full adders, including gates with more than two inputs."),
  aLevelRequirement("15.2-r2", "15.2", "skill", "Draw and derive truth tables for SR and JK flip-flops and explain their use as data-storage elements."),
  aLevelRequirement("15.2-r3", "15.2", "skill", "Apply Boolean algebra and De Morgan’s laws to simplify logic expressions and circuits; explain the benefits of Karnaugh maps and solve logic problems using them."),
  aLevelRequirement("16.1-r1", "16.1", "understanding", "Explain how operating systems maximise resource use and provide user interfaces that hide hardware complexity."),
  aLevelRequirement("16.1-r2", "16.1", "understanding", "Explain multitasking, process states and the need for scheduling, including round robin, shortest job first, first come first served and shortest remaining time."),
  aLevelRequirement("16.1-r3", "16.1", "application", "Explain kernel interrupt handling, virtual memory, paging, segmentation, page replacement and disk thrashing."),
  aLevelRequirement("16.2-r1", "16.2", "understanding", "Explain how an interpreter executes a program without producing a translated version, and explain compilation stages: lexical analysis, syntax analysis, code generation and optimisation."),
  aLevelRequirement("16.2-r2", "16.2", "skill", "Interpret syntax diagrams and BNF grammar and evaluate expressions using Reverse Polish Notation."),
  aLevelRequirement("17.1-r1", "17.1", "understanding", "Explain public and private keys, plaintext and ciphertext, symmetric and asymmetric cryptography, and encryption/decryption; explain how keys are used both to send a private message to an individual or organisation and to send a message that can be verified by the public; evaluate the purpose, benefits and drawbacks of quantum cryptography."),
  aLevelRequirement("17.1-r2", "17.1", "application", "Explain SSL/TLS in client-server communication, digital certificates, certificate acquisition and digital signatures; assess quantum cryptography."),
  aLevelRequirement("18.1-r1", "18.1", "skill", "Explain the purpose and structure of graphs and use A* and Dijkstra’s algorithms to search a graph; no algorithms are required for setting up, accessing or searching graph structures."),
  aLevelRequirement("18.1-r2", "18.1", "understanding", "Explain how artificial neural networks support machine learning, the reasons for using deep learning, machine learning and reinforcement learning, and supervised and unsupervised learning categories."),
  aLevelRequirement("18.1-r3", "18.1", "understanding", "Explain back propagation of errors and regression methods in machine learning."),
  aLevelRequirement("19.1-r1", "19.1", "skill", "Write algorithms for linear and binary search; state the conditions required for binary search and explain how its performance varies with the number of data items."),
  aLevelRequirement("19.1-r2", "19.1", "skill", "Write algorithms for insertion sort and bubble sort; explain how sorting performance may depend on the initial order and number of data items."),
  aLevelRequirement("19.1-r3", "19.1", "skill", "Write algorithms to find items in linked lists and binary trees; insert items into stacks, queues, linked lists and binary trees; and delete items from stacks, queues and linked lists. Explain graph ADTs, their key features and suitable uses; graph-structure code is not required."),
  aLevelRequirement("19.1-r4", "19.1", "understanding", "Explain how stacks, queues, linked lists, dictionaries and binary trees can be implemented using appropriate built-in types or other abstract data types."),
  aLevelRequirement("19.1-r5", "19.1", "application", "Compare algorithms that perform the same task using criteria such as time taken and memory used; use Big O notation to specify time and space complexity."),
  aLevelRequirement("19.2-r1", "19.2", "understanding", "Explain recursion, its essential features, how it is expressed in a programming language and when it is beneficial."),
  aLevelRequirement("19.2-r2", "19.2", "skill", "Write and trace recursive algorithms, including their base cases and recursive steps."),
  aLevelRequirement("19.2-r3", "19.2", "understanding", "Show awareness of what a compiler must do to translate recursive programming code, including the use of a stack and the unwinding of recursive calls."),
  aLevelRequirement("20.1-r1", "20.1", "understanding", "Explain programming paradigms and distinguish low-level, imperative/procedural, object-oriented and declarative approaches."),
  aLevelRequirement("20.1-r2", "20.1", "skill", "Write low-level instructions using immediate, direct, indirect, indexed and relative addressing, and write imperative code using variables, constructs, procedures and functions."),
  aLevelRequirement("20.1-r3", "20.1", "skill", "Explain and use OOP terminology: objects, properties/attributes, methods, classes, inheritance, polymorphism, containment (aggregation), encapsulation, getters, setters and instances; design suitable classes and write code demonstrating OOP."),
  aLevelRequirement("20.1-r4", "20.1", "skill", "Solve problems in declarative programming by writing appropriate facts and rules from supplied information, then write code that satisfies a goal using those facts and rules."),
  aLevelRequirement("20.2-r1", "20.2", "skill", "Write code to open files in read, write and append modes and close them; read records from and write records to files; perform file-processing operations on serial, sequential and random files."),
  aLevelRequirement("20.2-r2", "20.2", "understanding", "Explain exceptions, when exception handling is appropriate and how it improves program reliability."),
  aLevelRequirement("20.2-r3", "20.2", "skill", "Write program code that catches and handles exceptions appropriately."),
];

export const CAMBRIDGE_0478_ASSESSMENT_OBJECTIVES: CambridgeAssessmentObjective[] = [
  { id: "0478-AO1", syllabusId: "cambridge-0478", statement: "Know and understand computer-science principles and concepts.", weightingPercent: 40, status: "draft" },
  { id: "0478-AO2", syllabusId: "cambridge-0478", statement: "Apply principles and concepts to contexts, including analysing and designing computational or programming problems.", weightingPercent: 40, status: "draft" },
  { id: "0478-AO3", syllabusId: "cambridge-0478", statement: "Evaluate systems, make reasoned judgements and present conclusions when solving problems.", weightingPercent: 20, status: "draft" },
];

export const CAMBRIDGE_0478_EXAM_REQUIREMENTS: CambridgeExamRequirement[] = [
  { id: "0478-exam-pseudocode", syllabusId: "cambridge-0478", requirement: "For Paper 2 coding solutions, use the Cambridge pseudocode format; the scenario question permits pseudocode or Python, Visual Basic or Java.", status: "draft" },
  { id: "0478-exam-paper-1", syllabusId: "cambridge-0478", requirement: "Paper 1 is compulsory, 1 hour 45 minutes, 75 marks, 50%, Topics 1-6, no calculator.", status: "draft" },
  { id: "0478-exam-paper-2", syllabusId: "cambridge-0478", requirement: "Paper 2 is compulsory, 1 hour 45 minutes, 75 marks, 50%, Topics 7-10, includes a scenario-based question, no calculator.", status: "draft" },
  { id: "0478-practical", syllabusId: "cambridge-0478", requirement: "Practical programming, testing and debugging must be integrated into teaching even though the qualification is assessed through the two written papers.", status: "draft" },
  { id: "0478-guided-hours", syllabusId: "cambridge-0478", requirement: "Cambridge designs the syllabus around about 130 guided learning hours; this is guidance rather than a fixed learner schedule.", status: "draft" },
];

export const CAMBRIDGE_0478_COMMAND_WORDS = [
  "calculate", "compare", "define", "demonstrate", "describe", "evaluate", "explain", "give", "identify", "outline", "show", "state", "suggest",
] as const;

export const CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES: CambridgeAssessmentObjective[] = [
  { id: "9618-AO1", syllabusId: "cambridge-9618", statement: "Demonstrate knowledge and understanding of the principles and concepts of computer science, including abstraction, logic, algorithms and data representation.", asLevelWeightingPercent: 30, aLevelWeightingPercent: 30, status: "draft" },
  { id: "9618-AO2", syllabusId: "cambridge-9618", statement: "Apply knowledge and understanding of the principles and concepts of computer science, including to analyse problems in computational terms.", asLevelWeightingPercent: 40, aLevelWeightingPercent: 30, status: "draft" },
  { id: "9618-AO3", syllabusId: "cambridge-9618", statement: "Design, program and evaluate computer systems to solve problems, making reasoned judgements about these.", asLevelWeightingPercent: 30, aLevelWeightingPercent: 40, status: "draft" },
];

export const CAMBRIDGE_9618_EXAM_REQUIREMENTS: CambridgeExamRequirement[] = [
  { id: "9618-as-paper-1", syllabusId: "cambridge-9618", requirement: "AS Paper 1: Theory Fundamentals; 1 hour 30 minutes, 75 marks, Sections 1-8; external written paper, candidates answer all questions; no calculator; 50% of AS and 25% of A Level.", status: "draft" },
  { id: "9618-as-paper-2", syllabusId: "cambridge-9618", requirement: "AS Paper 2: Fundamental Problem-solving and Programming Skills; 2 hours, 75 marks, Sections 9-12; external written paper, candidates answer all questions in Cambridge pseudocode and are not required to write program code; Cambridge supplies an Insert containing pseudocode built-in functions and operators; no calculator; 50% of AS and 25% of A Level.", status: "draft" },
  { id: "9618-a-paper-3", syllabusId: "cambridge-9618", requirement: "A Level Paper 3: Advanced Theory; 1 hour 30 minutes, 75 marks, Sections 13-20; external written paper, candidates answer all questions; no calculator; 25% of A Level.", status: "draft" },
  { id: "9618-a-paper-4", syllabusId: "cambridge-9618", requirement: "A Level Paper 4: Practical; 2 hours 30 minutes, 75 marks, Sections 19-20 except low-level and declarative programming; scenario-based programming tasks; candidates submit complete program code and testing evidence on a centre-owned computer without internet or email; no calculator; 25% of A Level.", status: "draft" },
  { id: "9618-practical-languages", syllabusId: "cambridge-9618", requirement: "Paper 4 and course practice use Java console mode, Visual Basic .NET console mode (not Visual Basic 6.0 or earlier) or Python console mode. The Paper 4 source files supplied by Cambridge do not contain binary files.", status: "draft" },
  { id: "9618-guided-hours", syllabusId: "cambridge-9618", requirement: "Cambridge designs the course around about 180 guided learning hours for AS and about 360 for the full A Level. Candidates should practise programming systematically and save Paper 4 work regularly; the evidence document is required for marks.", status: "draft" },
];

export const CAMBRIDGE_9618_COMPONENTS = [
  {
    paper: 1 as const,
    title: "Theory Fundamentals",
    durationMinutes: 90,
    marks: 75,
    syllabusSections: ["1", "2", "3", "4", "5", "6", "7", "8"],
    format: "written" as const,
    asLevelWeightingPercent: 50,
    aLevelWeightingPercent: 25,
    ao1: 60,
    ao2: 40,
    ao3: 0,
    calculatorAllowed: false,
  },
  {
    paper: 2 as const,
    title: "Fundamental Problem-solving and Programming Skills",
    durationMinutes: 120,
    marks: 75,
    syllabusSections: ["9", "10", "11", "12"],
    format: "written-pseudocode" as const,
    asLevelWeightingPercent: 50,
    aLevelWeightingPercent: 25,
    ao1: 0,
    ao2: 40,
    ao3: 60,
    calculatorAllowed: false,
  },
  {
    paper: 3 as const,
    title: "Advanced Theory",
    durationMinutes: 90,
    marks: 75,
    syllabusSections: ["13", "14", "15", "16", "17", "18", "19", "20"],
    format: "written" as const,
    asLevelWeightingPercent: 0,
    aLevelWeightingPercent: 25,
    ao1: 60,
    ao2: 40,
    ao3: 0,
    calculatorAllowed: false,
  },
  {
    paper: 4 as const,
    title: "Practical",
    durationMinutes: 150,
    marks: 75,
    syllabusSections: ["19", "20"],
    excludedContent: ["low-level programming", "declarative programming"],
    format: "practical-programming" as const,
    asLevelWeightingPercent: 0,
    aLevelWeightingPercent: 25,
    ao1: 0,
    ao2: 0,
    ao3: 100,
    calculatorAllowed: false,
    internetAllowed: false,
    emailAllowed: false,
    programmingLanguages: ["Java (console mode)", "Visual Basic (.NET console mode)", "Python (console mode)"],
    completeProgramCodeRequired: true,
    testingEvidenceRequired: true,
    evidenceDocumentRequired: true,
    autosaveRecommended: true,
    sourceFilesContainBinaryFiles: false,
  },
] as const;

export const CAMBRIDGE_9618_ROUTES = [
  { route: "AS Level only", year: 1, papers: [1, 2] },
  { route: "A Level staged", year: 1, papers: [1, 2] },
  { route: "A Level staged", year: 2, papers: [3, 4] },
  { route: "A Level linear", year: 1, papers: [1, 2, 3, 4] },
] as const;

export const CAMBRIDGE_9618_COMMAND_WORDS = [
  "analyse", "assess", "calculate", "comment", "compare", "complete", "consider", "contrast", "define", "demonstrate", "describe", "develop", "discuss", "draw", "evaluate", "examine", "explain", "give", "identify", "justify", "outline", "predict", "sketch", "state", "suggest", "summarise", "write",
] as const;
