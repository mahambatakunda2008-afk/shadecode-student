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
  status: "draft" | "verified";
}

export interface CambridgeAssessmentObjective {
  id: string;
  syllabusId: "cambridge-0478" | "cambridge-9618";
  statement: string;
  weightingPercent: number;
  status: "draft" | "verified";
}

export interface CambridgeExamRequirement {
  id: string;
  syllabusId: "cambridge-0478" | "cambridge-0984" | "cambridge-2210" | "cambridge-9618";
  requirement: string;
  status: "draft" | "verified";
}

const retrievedAt = "2026-09-10";

export const CAMBRIDGE_CS_PROVENANCE: CurriculumProvenance = {
  authority: "Cambridge International",
  sourceDocument: "Cambridge Computer Science syllabuses 0478/0984/2210 (2026-2028) and 9618 (2027-2029)",
  sourceUrl: "https://www.cambridgeinternational.org/find-syllabus-materials/",
  retrievedAt,
  mappingStatus: "pending",
};

/** 0478/0984/2210 share the same teaching content; 0984 differs in grading. */

export const CAMBRIDGE_9618_AS_PROVENANCE: CurriculumProvenance = {
  authority: "Cambridge International",
  sourceDocument: "Cambridge International AS & A Level Computer Science 9618 syllabus for 2027, 2028 and 2029, Version 2, December 2025",
  sourceUrl: "https://www.cambridgeinternational.org/Images/721397-2027-2029-syllabus.pdf",
  retrievedAt: "2026-11-29",
  mappingStatus: "pending",
};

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


/**
 * Detailed AS-level 9618 learning requirements for the 2027-2029 syllabus.
 * Each row is a concise, teachable capability mapped to an exact syllabus
 * subsection. All remain draft until independently reconciled and verified.
 */
const as9618Requirement = (
  section: string,
  key: string,
  kind: CambridgeLearningRequirement["kind"],
  requirement: string,
): CambridgeLearningRequirement => ({
  id: `9618-${section.replace(".", "-")}-${key}`,
  syllabusId: "cambridge-9618",
  version: "2027-2029",
  section,
  kind,
  requirement,
  status: "draft",
});

export const CAMBRIDGE_9618_AS_REQUIREMENTS: CambridgeLearningRequirement[] = [
  // 1.1 Data representation
  as9618Requirement("1.1","a","understanding","Distinguish binary magnitudes from decimal magnitudes and correctly use kibi, mebi, gibi and tebi alongside kilo, mega, giga and tera."),
  as9618Requirement("1.1","b","skill","Convert integer values between binary, denary and hexadecimal, and work with BCD, one's complement and two's complement representations."),
  as9618Requirement("1.1","c","skill","Perform binary addition and subtraction with positive and negative integers, identify overflow and explain when it occurs."),
  as9618Requirement("1.1","d","application","Explain practical uses of BCD and hexadecimal, and represent character data using ASCII, extended ASCII and Unicode without memorising specific character codes."),
  // 1.2 Multimedia
  as9618Requirement("1.2","a","understanding","Explain bitmap encoding using pixels, file headers, image resolution, screen resolution and colour depth."),
  as9618Requirement("1.2","b","skill","Calculate estimated bitmap file sizes and explain how resolution and colour depth affect quality and storage requirements."),
  as9618Requirement("1.2","c","understanding","Explain vector graphic encoding using drawing objects, properties and drawing lists, and distinguish it from bitmap representation."),
  as9618Requirement("1.2","d","application","Choose and justify bitmap or vector representation for a specified graphics task."),
  as9618Requirement("1.2","e","understanding","Explain digital sound sampling using analogue and digital data, sampling rate and sampling resolution, including effects on accuracy and file size."),
  // 1.3 Compression
  as9618Requirement("1.3","a","understanding","Explain why files are compressed and distinguish lossy from lossless compression."),
  as9618Requirement("1.3","b","application","Explain and compare suitable compression methods for text, bitmap images, vector graphics and sound, including run-length encoding."),
  // 2.1 Networks including the internet
  as9618Requirement("2.1","a","understanding","Describe LAN and WAN characteristics and explain the purpose and benefits of networking devices."),
  as9618Requirement("2.1","b","application","Compare client-server and peer-to-peer models, including computer roles, subnetworks, benefits and drawbacks, and justify a model for a scenario."),
  as9618Requirement("2.1","c","understanding","Distinguish thin-client and thick-client systems and explain their implications."),
  as9618Requirement("2.1","d","skill","Describe bus, star, mesh and hybrid topologies, trace packet transmission across a given topology and justify a topology choice."),
  as9618Requirement("2.1","e","application","Explain public and private cloud computing and evaluate benefits and drawbacks for a given context."),
  as9618Requirement("2.1","f","understanding","Compare wired and wireless transmission and describe copper cable, fibre-optic cable, radio waves including Wi-Fi, microwaves and satellites."),
  as9618Requirement("2.1","g","understanding","Describe LAN hardware and its roles, including switches, servers, NICs, WNICs, wireless access points, cables, bridges and repeaters, and explain router functions."),
  as9618Requirement("2.1","h","understanding","Explain Ethernet collision detection and avoidance using CSMA/CD, bit streaming in real-time and on-demand modes, and the effects of bit rate and broadband speed."),
  as9618Requirement("2.1","i","understanding","Distinguish the internet from the World Wide Web and describe supporting internet hardware including modems, PSTN, dedicated lines and cellular networks."),
  as9618Requirement("2.1","j","skill","Explain IPv4 and IPv6 addressing, subnetting, device association, public versus private addresses and static versus dynamic addresses."),
  as9618Requirement("2.1","k","understanding","Explain how URLs locate web resources and describe the role of the Domain Name Service."),
  // 3.1 Computers and their components
  as9618Requirement("3.1","a","understanding","Explain the roles of input, output, primary memory and secondary or removable storage, including embedded systems and their trade-offs."),
  as9618Requirement("3.1","b","understanding","Describe the operation of laser printers, 3D printers, microphones, speakers, magnetic disks, flash memory, optical readers/writers, touchscreens and virtual-reality headsets."),
  as9618Requirement("3.1","c","understanding","Explain the purpose of buffers and compare RAM with ROM in appropriate systems."),
  as9618Requirement("3.1","d","evaluation","Compare SRAM and DRAM, explaining their characteristics and why each is suitable for different uses."),
  as9618Requirement("3.1","e","understanding","Distinguish PROM, EPROM and EEPROM and explain their uses."),
  as9618Requirement("3.1","f","application","Distinguish monitoring from control systems and explain the roles of sensors, actuators and feedback, including temperature, pressure, infrared and sound sensors."),
  // 3.2 Logic gates and logic circuits
  as9618Requirement("3.2","a","understanding","Recognise and explain NOT, AND, OR, NAND, NOR and XOR gates using the prescribed symbols."),
  as9618Requirement("3.2","b","skill","Construct truth tables for the specified logic gates and derive truth tables from expressions and circuits."),
  as9618Requirement("3.2","c","skill","Construct logic circuits and Boolean expressions from problem statements, truth tables and one another."),
  // 4.1 CPU architecture
  as9618Requirement("4.1","a","understanding","Explain the Von Neumann model and stored-program concept."),
  as9618Requirement("4.1","b","understanding","Explain the roles of general-purpose and special-purpose registers, including PC, MDR, MAR, ACC, IX, CIR and the status register."),
  as9618Requirement("4.1","c","understanding","Explain the roles of the ALU, control unit, system clock and immediate access store."),
  as9618Requirement("4.1","d","application","Trace data transfers using address, data and control buses and explain how processor type, core count, bus width, clock speed and cache affect performance."),
  as9618Requirement("4.1","e","understanding","Explain the purpose of USB, HDMI and VGA ports when connecting peripheral devices."),
  as9618Requirement("4.1","f","skill","Describe and trace the fetch-execute cycle using register-transfer notation."),
  as9618Requirement("4.1","g","understanding","Explain interrupt causes and uses, the role of an interrupt service routine, when interrupts are detected in the fetch-execute cycle and how they are handled."),
  // 4.2 Assembly language
  as9618Requirement("4.2","a","understanding","Explain the relationship between assembly language and machine code and describe the two-pass assembly process."),
  as9618Requirement("4.2","b","skill","Apply both passes of an assembler to a simple assembly program and trace the program's execution."),
  as9618Requirement("4.2","c","understanding","Classify instructions as data movement, input/output, arithmetic, conditional or unconditional control flow, and comparison operations."),
  as9618Requirement("4.2","d","skill","Use and distinguish immediate, direct, indirect, indexed and relative addressing modes within the syllabus instruction-set model."),
  // 4.3 Bit manipulation
  as9618Requirement("4.3","a","skill","Perform logical, arithmetic and cyclic binary shifts to the left and right."),
  as9618Requirement("4.3","b","application","Explain how bit manipulation can monitor or control a device."),
  as9618Requirement("4.3","c","skill","Apply bitwise AND, OR and XOR operations and use bit masks to test and set individual bits."),
  // 5.1 Operating systems
  as9618Requirement("5.1","a","understanding","Explain why a computer system needs an operating system and describe its memory, file, security, hardware and process management tasks."),
  as9618Requirement("5.1","b","understanding","Explain the purpose of operating-system utilities including disk formatting, virus checking, defragmentation, disk analysis/repair, compression and backup."),
  as9618Requirement("5.1","c","application","Explain how program libraries and DLLs support software development and evaluate their benefits."),
  // 5.2 Language translators
  as9618Requirement("5.2","a","understanding","Explain why assemblers, compilers and interpreters are required and how each translates or executes programs."),
  as9618Requirement("5.2","b","evaluation","Compare compiler and interpreter benefits and drawbacks, justify their use and recognise partially compiled and interpreted systems such as Java."),
  as9618Requirement("5.2","c","understanding","Describe IDE features for coding, context-sensitive prompts, syntax-error detection, code presentation and debugging."),
  // 6.1 Data security
  as9618Requirement("6.1","a","understanding","Distinguish security, privacy and data integrity and explain why both data and computer systems need protection."),
  as9618Requirement("6.1","b","understanding","Describe account controls, passwords, authentication, digital signatures, biometrics, firewalls, anti-virus, anti-spyware and encryption."),
  as9618Requirement("6.1","c","application","Explain network and internet threats including malware, viruses, spyware, hackers, phishing and pharming, and describe ways to reduce risk."),
  as9618Requirement("6.1","d","understanding","Explain how encryption and access rights protect data."),
  // 6.2 Data integrity
  as9618Requirement("6.2","a","understanding","Explain how validation and verification protect data integrity and distinguish their purposes."),
  as9618Requirement("6.2","b","skill","Apply range, format, length, presence, existence and limit checks, and check digits, to validate data."),
  as9618Requirement("6.2","c","skill","Compare visual checking and double entry for data-entry verification, and parity and checksum methods for transfer verification."),
  // 7.1 Ethics and ownership
  as9618Requirement("7.1","a","understanding","Explain the purpose of professional computing ethics and the role of bodies such as BCS and IEEE."),
  as9618Requirement("7.1","b","evaluation","Evaluate ethical and unethical actions in computing scenarios and their likely impacts."),
  as9618Requirement("7.1","c","understanding","Explain the purpose of copyright legislation and distinguish Free Software Foundation, Open Source Initiative, shareware and commercial licensing approaches."),
  as9618Requirement("7.1","d","evaluation","Evaluate AI applications and their social, economic and environmental impacts."),
  // 8.1 Database concepts
  as9618Requirement("8.1","a","understanding","Explain limitations of file-based data storage and how relational databases address them."),
  as9618Requirement("8.1","b","understanding","Use relational terminology accurately, including entity, table, record, field, tuple, attribute, primary/candidate/secondary/foreign keys, relationships, referential integrity and indexing."),
  as9618Requirement("8.1","c","skill","Represent database designs using entity-relationship diagrams and identify relationship cardinalities."),
  as9618Requirement("8.1","d","understanding","Explain first, second and third normal forms and identify whether tables satisfy 3NF."),
  as9618Requirement("8.1","e","skill","Produce a normalised relational database design from a written description, data set or unnormalised tables."),
  // 8.2 Database management systems
  as9618Requirement("8.2","a","understanding","Explain DBMS features for data management and data dictionaries, data modelling and logical schemas."),
  as9618Requirement("8.2","b","understanding","Explain how a DBMS supports data integrity, security, backups and user/group access rights."),
  as9618Requirement("8.2","c","understanding","Describe the purpose and practical use of a DBMS developer interface and query processor."),
  // 8.3 DDL and DML
  as9618Requirement("8.3","a","understanding","Distinguish DDL for database structure from DML for querying and maintaining stored data, and explain SQL's role."),
  as9618Requirement("8.3","b","skill","Interpret and write simple DDL using CREATE DATABASE, CREATE TABLE and ALTER TABLE with the prescribed CHARACTER, VARCHAR, BOOLEAN, INTEGER, REAL, DATE and TIME types."),
  as9618Requirement("8.3","c","skill","Define primary and foreign keys using the prescribed SQL syntax and references."),
  as9618Requirement("8.3","d","skill","Write and interpret DML for up to two tables using SELECT, FROM, WHERE, ORDER BY, GROUP BY, INNER JOIN, SUM, COUNT and AVG, plus INSERT, DELETE and UPDATE."),
  // 9.1 Computational thinking
  as9618Requirement("9.1","a","understanding","Explain abstraction, why it is useful and how it removes non-essential detail from a model."),
  as9618Requirement("9.1","b","skill","Produce an abstract model of a system by retaining only details relevant to the problem."),
  as9618Requirement("9.1","c","skill","Decompose a problem into sub-problems and identify suitable modules, procedures or functions."),
  // 9.2 Algorithms
  as9618Requirement("9.2","a","understanding","Explain an algorithm as a finite, defined sequence of steps that solves a problem."),
  as9618Requirement("9.2","b","skill","Choose meaningful identifiers, document them in an identifier table and write pseudocode using input, processing and output."),
  as9618Requirement("9.2","c","skill","Write and trace pseudocode using sequence, selection and iteration, and express algorithms using structured English, flowcharts or pseudocode."),
  as9618Requirement("9.2","d","skill","Translate between structured English, flowcharts and pseudocode, including drawing a flowchart from either textual or pseudocode descriptions."),
  as9618Requirement("9.2","e","skill","Apply stepwise refinement and logic statements to develop algorithms to a level suitable for programming, using Cambridge pseudocode conventions."),
  // 10.1 Data types and records
  as9618Requirement("10.1","a","skill","Select appropriate INTEGER, REAL, CHAR, STRING, BOOLEAN, DATE, ARRAY and FILE data types for a problem."),
  as9618Requirement("10.1","b","understanding","Explain how a record groups related fields of different data types under one identifier."),
  as9618Requirement("10.1","c","skill","Define records in pseudocode and read from and write data to record structures."),
  // 10.2 Arrays
  as9618Requirement("10.2","a","understanding","Use array terminology accurately, including index, upper bound and lower bound."),
  as9618Requirement("10.2","b","application","Choose between one-dimensional and two-dimensional arrays for a specified task."),
  as9618Requirement("10.2","c","skill","Declare, initialise, traverse and process one-dimensional and two-dimensional arrays using pseudocode."),
  as9618Requirement("10.2","d","skill","Trace and write bubble-sort and linear-search algorithms for array data."),
  // 10.3 Files
  as9618Requirement("10.3","a","understanding","Explain why persistent file storage is needed in addition to in-memory data structures."),
  as9618Requirement("10.3","b","skill","Write pseudocode to handle text files containing one or more lines, following the prescribed file operations."),
  // 10.4 Abstract data types
  as9618Requirement("10.4","a","understanding","Explain an abstract data type as a collection of data and operations, and identify stacks, queues and linked lists as examples."),
  as9618Requirement("10.4","b","evaluation","Describe stack, queue and linked-list behaviour and justify which is appropriate for a given situation."),
  as9618Requirement("10.4","c","skill","Add, edit and delete data in stack, queue and linked-list structures without being required to write their pseudocode implementations."),
  as9618Requirement("10.4","d","understanding","Explain how stacks, queues and linked lists can be implemented using arrays."),
  // 11.1 Programming basics
  as9618Requirement("11.1","a","skill","Convert a supplied flowchart or structured-English design into Cambridge pseudocode."),
  as9618Requirement("11.1","b","skill","Declare and initialise constants and variables, assign values and construct arithmetic and logical expressions."),
  as9618Requirement("11.1","c","skill","Write pseudocode for keyboard input, console output and the use of supplied built-in functions or library routines."),
  // 11.2 Constructs
  as9618Requirement("11.2","a","skill","Write IF, IF-ELSE and nested IF statements and use CASE selection in pseudocode."),
  as9618Requirement("11.2","b","skill","Write count-controlled, pre-condition and post-condition loops in Cambridge pseudocode."),
  as9618Requirement("11.2","c","application","Select and justify the most suitable selection or loop construct for a problem, including termination conditions."),
  // 11.3 Structured programming
  as9618Requirement("11.3","a","skill","Define and call procedures and identify problems that should be decomposed into procedures."),
  as9618Requirement("11.3","b","skill","Define and use functions in expressions and distinguish returned values from procedure behaviour."),
  as9618Requirement("11.3","c","understanding","Use procedure and function terminology accurately, including header, interface, parameter, argument and return value."),
  as9618Requirement("11.3","d","skill","Use zero, one or multiple parameters and distinguish pass-by-value from pass-by-reference."),
  as9618Requirement("11.3","e","application","Write clear, efficient and appropriately decomposed pseudocode using procedures and functions."),
  // 12.1 Program development life cycle
  as9618Requirement("12.1","a","understanding","Explain the purpose of a program development life cycle and the analysis, design, coding, testing and maintenance stages."),
  as9618Requirement("12.1","b","evaluation","Describe waterfall, iterative and rapid application development life cycles and compare their principles, benefits and drawbacks."),
  as9618Requirement("12.1","c","application","Select and justify a development life cycle for a program based on its requirements and context."),
  // 12.2 Program design
  as9618Requirement("12.2","a","understanding","Explain how structure charts decompose a problem and show modules and the parameters passed between them."),
  as9618Requirement("12.2","b","skill","Construct a structure chart for a problem and derive equivalent pseudocode from it."),
  as9618Requirement("12.2","c","understanding","Explain how state-transition diagrams document algorithm behaviour and changes between states."),
  // 12.3 Program testing and maintenance
  as9618Requirement("12.3","a","understanding","Distinguish syntax, logic and run-time errors, locate faults and correct identified errors."),
  as9618Requirement("12.3","b","evaluation","Explain and select suitable dry runs, walkthroughs, white-box, black-box, integration, alpha, beta, acceptance and stub testing."),
  as9618Requirement("12.3","c","skill","Create test strategies and plans and choose normal, abnormal and extreme or boundary test data."),
  as9618Requirement("12.3","d","understanding","Explain the need for continuing maintenance and distinguish perfective, adaptive and corrective maintenance."),
  as9618Requirement("12.3","e","application","Analyse an existing program and make justified amendments that improve its functionality."),
];

export const CAMBRIDGE_9618_ASSESSMENT_OBJECTIVES: CambridgeAssessmentObjective[] = [
  { id: "9618-AO1", syllabusId: "cambridge-9618", statement: "Demonstrate knowledge and understanding of computer-science principles and concepts.", weightingPercent: 30, status: "draft" },
  { id: "9618-AO2", syllabusId: "cambridge-9618", statement: "Apply knowledge and understanding to analyse and solve computer-science problems.", weightingPercent: 40, status: "draft" },
  { id: "9618-AO3", syllabusId: "cambridge-9618", statement: "Design, program and evaluate computer-based solutions and make reasoned judgements.", weightingPercent: 30, status: "draft" },
];

export const CAMBRIDGE_9618_EXAM_REQUIREMENTS: CambridgeExamRequirement[] = [
  { id: "9618-as-paper-1", syllabusId: "cambridge-9618", requirement: "AS Paper 1 assesses Sections 1-8 through an external written theory paper.", status: "draft" },
  { id: "9618-as-paper-2", syllabusId: "cambridge-9618", requirement: "AS Paper 2 assesses Sections 9-12 and tests problem-solving/programming skills using pseudocode rather than requiring programming code.", status: "draft" },
  { id: "9618-a-paper-3", syllabusId: "cambridge-9618", requirement: "A Level Paper 3 assesses Sections 13-20 as an external written advanced-theory paper.", status: "draft" },
  { id: "9618-a-paper-4", syllabusId: "cambridge-9618", requirement: "A Level Paper 4 is a practical programming assessment focused on Sections 19-20, excluding low-level and declarative programming.", status: "draft" },
  { id: "9618-practical-languages", syllabusId: "cambridge-9618", requirement: "Centre programming experience should use Java console mode, Visual Basic console mode or Python console mode.", status: "draft" },
  { id: "9618-guided-hours", syllabusId: "cambridge-9618", requirement: "Cambridge designs the course around about 180 guided learning hours for AS and about 360 for the full A Level.", status: "draft" },
];

export const CAMBRIDGE_9618_COMMAND_WORDS = [
  "analyse", "assess", "calculate", "comment", "compare", "complete", "consider", "contrast", "define", "demonstrate", "describe", "develop", "discuss", "draw", "evaluate", "examine", "explain", "give", "identify", "justify", "outline", "predict", "sketch", "state", "suggest", "summarise", "write",
] as const;
