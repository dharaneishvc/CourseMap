// Invented sample college. Nothing here comes from a real institute.
// Loaded by `npm run seed` (and by `npm run dev` on an empty database) only when institute.json has "sample": true.
import type pg from "pg";

type Ltp = `${number}-${number}-${number}`;
/** code, title, category, offered by, L-T-P, credits (null = program without credits) */
type CourseRow = [string, string, string, string, Ltp, number | null, CourseOpts?];
type CourseOpts = {
  creditType?: "graded" | "pass_fail" | "non_credit";
  status?: "draft" | "published" | "withdrawn";
  pending?: boolean;
  replaces?: string;
  marks?: "theory" | "lab" | "bad";
  full?: Details;
  prereq?: (string | { note: string })[];
};
type Details = Record<string, unknown>;

const CSE = "Computer Science", ECE = "Electronics", MATH = "Mathematics", PHY = "Physics", MGT = "Management",
  HUM = "Humanities", MECH = "Mechanical", CHEM = "Chemistry", EEE = "Electrical", ECO = "Economics";

const dsa23: Details = {
  objectives: ["Understand common data structures and when to use each", "Analyse the running time of algorithms", "Design efficient algorithms for real problems"],
  units: [
    { no: 1, title: "Linear structures", content: "Arrays, linked lists, stacks and queues. Amortised analysis of dynamic arrays.", hours: 9 },
    { no: 2, title: "Trees", content: "Binary trees, binary search trees, AVL trees, heaps and priority queues.", hours: 9 },
    { no: 3, title: "Hashing", content: "Hash functions, chaining, open addressing, load factor.", hours: 8 },
    { no: 4, title: "Graphs", content: "Representations, BFS, DFS, shortest paths (Dijkstra, Bellman-Ford), minimum spanning trees.", hours: 10 },
    { no: 5, title: "Algorithm design", content: "Divide and conquer, greedy methods, dynamic programming with examples.", hours: 9 },
  ],
  outcomes: [
    { code: "CO1", text: "Choose the right data structure for a problem", level: "Apply" },
    { code: "CO2", text: "Analyse time and space complexity", level: "Analyse" },
    { code: "CO3", text: "Implement graph algorithms", level: "Apply" },
    { code: "CO4", text: "Design algorithms using standard techniques", level: "Create" },
  ],
  copo: { CO1: { PO1: 3, PO2: 2, PSO1: 2 }, CO2: { PO1: 2, PO2: 3 }, CO3: { PO3: 3, PO5: 2, PSO1: 3 }, CO4: { PO3: 3, PO4: 2, PSO2: 2 } },
  marks: [
    { name: "Midterm", side: "internal", weight: 20, note: "" },
    { name: "Quizzes", side: "internal", weight: 10, note: "Best 3 of 4" },
    { name: "Lab work", side: "internal", weight: 40, note: "Weekly programs and a lab exam" },
    { name: "End exam", side: "external", weight: 30, note: "3 hours" },
  ],
  textbooks: ["T. H. Cormen et al., Introduction to Algorithms, 4th ed., MIT Press"],
  references: ["M. A. Weiss, Data Structures and Algorithm Analysis in C++, Pearson", "R. Sedgewick, Algorithms, Addison-Wesley"],
  extra: [{ title: "Lab experiments", content: "1. Stack and queue using arrays\n2. Linked list operations\n3. BST insert and delete\n4. Heap sort\n5. BFS and DFS\n6. Dijkstra's algorithm" }],
};

const dsa19: Details = {
  objectives: ["Learn basic data structures"],
  units: [
    { no: 1, title: "Arrays and lists", content: "Arrays, singly and doubly linked lists.", hours: 10 },
    { no: 2, title: "Stacks and queues", content: "Applications, expression evaluation.", hours: 10 },
    { no: 3, title: "Trees", content: "Binary trees, BST, traversal.", hours: 12 },
    { no: 4, title: "Sorting and searching", content: "Bubble, insertion, merge, quick sort. Binary search.", hours: 13 },
  ],
  outcomes: [{ code: "CO1", text: "Implement basic data structures", level: "Apply" }],
  marks: [
    { name: "Midterm", side: "internal", weight: 30, note: "" },
    { name: "Assignments", side: "internal", weight: 20, note: "" },
    { name: "End exam", side: "external", weight: 50, note: "3 hours" },
  ],
  textbooks: ["E. Horowitz, S. Sahni, Fundamentals of Data Structures in C, Universities Press"],
};

const calculus: Details = {
  objectives: ["Build the calculus needed for engineering"],
  units: [
    { no: 1, title: "Differential calculus", content: "Limits, continuity, mean value theorems, Taylor series.", hours: 12 },
    { no: 2, title: "Integral calculus", content: "Definite integrals, area, volume, improper integrals.", hours: 12 },
    { no: 3, title: "Multivariable calculus", content: "Partial derivatives, maxima and minima, double and triple integrals.", hours: 12 },
  ],
  outcomes: [
    { code: "CO1", text: "Apply derivatives to engineering problems", level: "Apply" },
    { code: "CO2", text: "Evaluate multiple integrals", level: "Apply" },
  ],
  textbooks: ["G. B. Thomas, Calculus, Pearson"],
};

const ml23: Details = {
  objectives: ["Understand the main families of machine learning models", "Train and evaluate models on real data"],
  units: [
    { no: 1, title: "Foundations", content: "Supervised and unsupervised learning, bias and variance, cross-validation.", hours: 8 },
    { no: 2, title: "Linear models", content: "Linear and logistic regression, regularisation, gradient descent.", hours: 9 },
    { no: 3, title: "Trees and ensembles", content: "Decision trees, random forests, boosting.", hours: 8 },
    { no: 4, title: "Neural networks", content: "Perceptron, backpropagation, basics of deep learning.", hours: 10 },
    { no: 5, title: "Unsupervised learning", content: "k-means, hierarchical clustering, PCA.", hours: 7 },
  ],
  outcomes: [
    { code: "CO1", text: "Select a suitable model for a task", level: "Evaluate" },
    { code: "CO2", text: "Train, tune and evaluate models", level: "Apply" },
  ],
  copo: { CO1: { PO1: 2, PO2: 3, PSO2: 3 }, CO2: { PO3: 2, PO5: 3, PSO2: 3 } },
  marks: [
    { name: "Midterm", side: "internal", weight: 20, note: "" },
    { name: "Project", side: "internal", weight: 30, note: "Team of 3" },
    { name: "End exam", side: "external", weight: 50, note: "3 hours" },
  ],
  textbooks: ["C. M. Bishop, Pattern Recognition and Machine Learning, Springer"],
  references: ["A. Geron, Hands-On Machine Learning, O'Reilly"],
};

const courses: CourseRow[] = [
  // Shared first-year courses, introduced in 2019 and still used
  ["19MA101", "Calculus", "Basic", MATH, "3-1-0", 4, { full: calculus, marks: "theory" }],
  ["19MA102", "Linear Algebra", "Basic", MATH, "3-1-0", 4, { prereq: ["19MA101"] }],
  ["19PH101", "Engineering Physics", "Basic", PHY, "3-0-2", 4, { marks: "lab" }],
  ["19CY101", "Engineering Chemistry", "Basic", CHEM, "3-0-2", 4, { marks: "lab" }],
  ["19EN101", "Communicative English", "HASS", HUM, "2-0-2", 3],
  ["19CS101", "Problem Solving and C Programming", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["19ME101", "Engineering Graphics", "STEM", MECH, "1-0-4", 3, { marks: "lab" }],
  ["19EE101", "Basic Electrical Engineering", "STEM", EEE, "3-0-2", 4],
  ["19HU101", "Culture and Values", "HASS", HUM, "2-0-0", 2, { creditType: "pass_fail" }],
  ["19PE101", "Physical Education", "HASS", HUM, "0-0-2", null, { creditType: "non_credit" }],
  // B.Tech CSE 2019 only
  ["19CS201", "Data Structures", "Core", CSE, "3-0-2", 4, { full: dsa19 }],
  ["19CS202", "Digital Logic", "Core", CSE, "3-0-2", 4],
  ["19CS203", "Object Oriented Programming", "Core", CSE, "3-0-2", 4],
  ["19CS204", "Discrete Mathematics", "Basic", MATH, "3-1-0", 4],
  ["19CS301", "Operating Systems", "Core", CSE, "3-0-2", 4],
  ["19CS302", "Database Management Systems", "Core", CSE, "3-0-2", 4],
  ["19CS303", "Computer Organisation", "Core", CSE, "3-1-0", 4],
  ["19CS305", "Software Engineering", "Core", CSE, "3-0-0", 3],
  ["19CS306", "Computer Networks", "Core", CSE, "3-0-2", 4],
  ["19CS401", "Compiler Design", "Core", CSE, "3-0-2", 4],
  ["19CS402", "Theory of Computation", "Core", CSE, "3-1-0", 4],
  ["19CS411", "Cloud Computing", "Elective", CSE, "3-0-0", 3],
  ["19CS412", "Information Security", "Elective", CSE, "3-0-0", 3],
  ["19CS413", "Data Mining", "Elective", CSE, "3-0-0", 3],
  ["19CS499", "Project", "Project", CSE, "0-0-24", 12],
  // B.Tech CSE 2023
  ["23CS201", "Object Oriented Programming in Java", "Core", CSE, "3-0-2", 4, { replaces: "19CS203", marks: "lab" }],
  ["23CS202", "Data Structures and Algorithms", "Core", CSE, "3-1-2", 5, { replaces: "19CS201", full: dsa23, prereq: ["19CS101", { note: "Basic programming in any language" }] }],
  ["23CS203", "Digital Design", "Core", CSE, "3-0-2", 4, { replaces: "19CS202", marks: "lab" }],
  ["23MA201", "Probability and Statistics", "Basic", MATH, "3-0-2", 4, { marks: "theory", prereq: ["19MA101"] }],
  ["23CS204", "Discrete Structures", "Basic", MATH, "3-1-0", 4, { replaces: "19CS204", marks: "theory" }],
  ["23CS301", "Operating Systems", "Core", CSE, "3-0-2", 4, { replaces: "19CS301", marks: "lab" }],
  ["23CS302", "Database Systems", "Core", CSE, "3-0-2", 4, { replaces: "19CS302", marks: "lab" }],
  ["23CS303", "Computer Architecture", "Core", CSE, "3-1-0", 4, { replaces: "19CS303", marks: "theory" }],
  ["23CS315", "Computer Networks", "Core", CSE, "3-0-2", 4, { replaces: "19CS306", marks: "lab" }],
  ["23AI301", "Machine Learning", "Core", CSE, "3-0-2", 4, { full: ml23, prereq: ["23MA201", "19MA102"] }],
  ["23CS401", "Compiler Design", "Core", CSE, "3-0-2", 4, { replaces: "19CS401", marks: "lab" }],
  ["23CS402", "Theory of Computation", "Core", CSE, "3-1-0", 4, { replaces: "19CS402", marks: "theory" }],
  ["23TMP-01", "Design Thinking", "HASS", HUM, "1-0-2", 2, { pending: true }],
  ["23CS411", "Cloud Computing", "Elective", CSE, "3-0-0", 3, { replaces: "19CS411", marks: "theory" }],
  ["23CS412", "Cyber Security", "Elective", CSE, "3-0-0", 3, { replaces: "19CS412", marks: "theory" }],
  ["23CS413", "Blockchain Technologies", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23CS414", "Mobile App Development", "Elective", CSE, "2-0-2", 3, { marks: "lab" }],
  ["23CS421", "Distributed Systems", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23CS422", "Quantum Computing", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23CS415", "Cryptography", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23CS416", "Ethical Hacking", "Elective", CSE, "2-0-2", 3, { marks: "lab", prereq: ["23CS315"] }],
  ["23CS417", "Big Data Analytics", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23CS499", "Project", "Project", CSE, "0-0-24", 12, { replaces: "19CS499" }],
  ["23HU301", "Professional Ethics", "HASS", HUM, "2-0-0", 2, { marks: "theory" }],
  ["23MG301", "Engineering Economics", "HASS", MGT, "3-0-0", 3, { marks: "theory" }],
  ["23HU311", "Indian Philosophy", "HASS", HUM, "3-0-0", 3],
  ["23HU312", "Film Studies", "HASS", HUM, "3-0-0", 3],
  ["23MG311", "Entrepreneurship", "HASS", MGT, "3-0-0", 3],
  // Minor in AI (also used as electives)
  ["23AI302", "Deep Learning", "Elective", CSE, "3-0-2", 4, { marks: "lab", prereq: ["23AI301"] }],
  ["23AI303", "Natural Language Processing", "Elective", CSE, "3-0-2", 4, { marks: "lab", prereq: ["23AI301"] }],
  ["23AI304", "Computer Vision", "Elective", CSE, "3-0-2", 4, { marks: "lab", prereq: ["23AI301"] }],
  ["23AI305", "Reinforcement Learning", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  // B.Tech ECE 2023
  ["23EC201", "Signals and Systems", "Core", ECE, "3-1-0", 4, { marks: "theory" }],
  ["23EC202", "Electronic Devices and Circuits", "Core", ECE, "3-0-2", 4, { marks: "lab" }],
  ["23EC203", "Network Theory", "Core", ECE, "3-1-0", 4, { marks: "theory" }],
  ["23EC301", "Analog Communication", "Core", ECE, "3-0-2", 4, { marks: "lab" }],
  ["23EC302", "Digital Signal Processing", "Core", ECE, "3-0-2", 4, { marks: "lab" }],
  ["23EC303", "Microprocessors and Microcontrollers", "Core", ECE, "3-0-2", 4, { marks: "lab" }],
  ["23EC304", "Electromagnetic Fields", "Core", ECE, "3-1-0", 4, { marks: "theory" }],
  ["23EC401", "VLSI Design", "Core", ECE, "3-0-2", 4, { marks: "lab" }],
  ["23EC402", "Wireless Communication", "Core", ECE, "3-0-0", 3, { marks: "theory" }],
  ["23EC411", "Embedded Systems", "Elective", ECE, "3-0-0", 3, { marks: "theory" }],
  ["23EC412", "Antenna Design", "Elective", ECE, "3-0-0", 3, { marks: "theory" }],
  ["23EC499", "Project", "Project", ECE, "0-0-24", 12],
  // BCA 2021 and 2024
  ["21CA101", "Programming in C", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["21CA102", "Mathematics for Computing", "Basic", MATH, "3-1-0", 4, { marks: "theory" }],
  ["21CA103", "Digital Fundamentals", "Core", CSE, "3-0-0", 3, { marks: "theory" }],
  ["21CA201", "Data Structures using C", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["21CA202", "Web Technologies", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["21CA203", "Database Concepts", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["21CA301", "Java Programming", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["21CA302", "Software Testing", "Core", CSE, "3-0-0", 3, { marks: "theory" }],
  ["21CA399", "Project", "Project", CSE, "0-0-12", 6],
  ["24CA202", "Full Stack Web Development", "Core", CSE, "3-0-2", 4, { replaces: "21CA202", marks: "lab" }],
  ["24CA301", "Python Programming", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["24CA302", "Cloud Fundamentals", "Core", CSE, "3-0-0", 3, { marks: "theory" }],
  // Integrated M.Sc Physics 2022
  ["22PH101", "Mechanics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH102", "Physics Lab I", "Core", PHY, "0-0-4", 2, { marks: "lab" }],
  ["22PH201", "Electricity and Magnetism", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH202", "Waves and Optics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH301", "Thermal Physics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH302", "Mathematical Physics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH401", "Quantum Mechanics I", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH402", "Electronics", "Core", PHY, "3-0-2", 4, { marks: "lab" }],
  ["22PH501", "Statistical Mechanics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH502", "Quantum Mechanics II", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH601", "Solid State Physics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH602", "Nuclear Physics", "Core", PHY, "3-0-0", 3, { marks: "theory" }],
  ["22PH701", "Classical Electrodynamics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH702", "Computational Physics", "Core", PHY, "2-0-4", 4, { marks: "lab" }],
  ["22PH801", "Atomic and Molecular Physics", "Core", PHY, "3-1-0", 4, { marks: "theory" }],
  ["22PH802", "Astrophysics", "Elective", PHY, "3-0-0", 3, { marks: "theory" }],
  ["22PH901", "Particle Physics", "Core", PHY, "3-0-0", 3, { marks: "theory" }],
  ["22PH902", "Research Methodology", "Core", PHY, "2-0-0", 2, { marks: "theory" }],
  ["22PH999", "Dissertation", "Project", PHY, "0-0-32", 16],
  // M.Tech Data Science 2023
  ["23DS501", "Mathematics for Data Science", "Core", MATH, "3-1-0", 4, { marks: "theory" }],
  ["23DS502", "Big Data Systems", "Core", CSE, "3-0-2", 4, { marks: "lab" }],
  ["23DS503", "Data Visualisation", "Core", CSE, "2-0-2", 3, { marks: "lab" }],
  ["23DS504", "Statistical Inference", "Core", MATH, "3-0-0", 3, { marks: "theory" }],
  ["23DS511", "Time Series Analysis", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23DS512", "Recommender Systems", "Elective", CSE, "3-0-0", 3, { marks: "theory" }],
  ["23DS599", "Dissertation", "Project", CSE, "0-0-40", 20],
  // MBA, trimesters, 2022 and 2025
  ["22MB101", "Principles of Management", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB102", "Managerial Economics", "Core", ECO, "3-0-0", 3, { marks: "theory" }],
  ["22MB103", "Financial Accounting", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB104", "Organisational Behaviour", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB105", "Marketing Management", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB106", "Business Statistics", "Basic", MATH, "3-0-0", 3, { marks: "theory" }],
  ["22MB201", "Corporate Finance", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB202", "Operations Management", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB203", "Human Resource Management", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB204", "Business Analytics", "Core", MGT, "2-0-2", 3, { marks: "lab" }],
  ["22MB301", "Strategic Management", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB302", "Business Law", "Core", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB311", "Digital Marketing", "Elective", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB312", "Investment Banking", "Elective", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB313", "Supply Chain Management", "Elective", MGT, "3-0-0", 3, { marks: "theory" }],
  ["22MB390", "Summer Internship", "Project", MGT, "0-0-12", 6, { creditType: "pass_fail" }],
  ["25MB204", "Business Analytics with AI", "Core", MGT, "2-0-2", 3, { replaces: "22MB204", marks: "lab" }],
  ["25MB314", "Sustainability and ESG", "Elective", MGT, "3-0-0", 3, { marks: "theory" }],
  // B.A. Economics, yearly, no credits, 2021
  ["21EC1A", "Microeconomics", "Core", ECO, "4-1-0", null],
  ["21EC1B", "Indian Economy", "Core", ECO, "4-1-0", null],
  ["21EC1C", "English Literature", "HASS", HUM, "4-0-0", null],
  ["21EC2A", "Macroeconomics", "Core", ECO, "4-1-0", null],
  ["21EC2B", "Statistics for Economics", "Basic", MATH, "4-1-0", null],
  ["21EC2C", "Political Science", "HASS", HUM, "4-0-0", null],
  ["21EC3A", "Development Economics", "Core", ECO, "4-1-0", null],
  ["21EC3B", "International Trade", "Core", ECO, "4-1-0", null],
  ["21EC3C", "Econometrics", "Core", ECO, "4-1-0", null],
  // Diploma in Mechanical Engineering 2023
  ["23DM101", "Workshop Practice", "Core", MECH, "1-0-6", 4, { marks: "lab" }],
  ["23DM102", "Applied Mathematics", "Basic", MATH, "3-1-0", 4, { marks: "theory" }],
  ["23DM103", "Engineering Drawing", "Core", MECH, "1-0-4", 3, { marks: "lab" }],
  ["23DM201", "Strength of Materials", "Core", MECH, "3-1-0", 4, { marks: "theory" }],
  ["23DM202", "Thermal Engineering", "Core", MECH, "3-0-2", 4, { marks: "lab" }],
  ["23DM203", "Manufacturing Processes", "Core", MECH, "3-0-2", 4, { marks: "lab" }],
  ["23DM301", "CAD and CAM", "Core", MECH, "2-0-4", 4, { marks: "lab" }],
  ["23DM302", "Industrial Management", "HASS", MGT, "3-0-0", 3, { marks: "theory" }],
  ["23DM399", "Industrial Training", "Project", MECH, "0-0-12", 6, { creditType: "pass_fail" }],
  // Certificate in Data Analytics, 6 months, 2024
  ["24DA001", "Excel and SQL for Analysis", "Core", CSE, "2-0-2", 3, { marks: "lab" }],
  ["24DA002", "Python for Data Analysis", "Core", CSE, "2-0-2", 3, { marks: "lab" }],
  ["24DA003", "Dashboards and Storytelling", "Core", CSE, "1-0-2", 2, { marks: "lab" }],
  // Draft course used by the 2027 draft program: it blocks publishing until it is published too
  ["27AI310", "Generative AI", "Core", CSE, "3-0-2", 4, { status: "draft", marks: "bad", prereq: ["23AI301"] }],
  // Withdrawn: old programs still link to it
  ["19CS414", "Mainframe Systems", "Elective", CSE, "3-0-0", 3, { status: "withdrawn" }],
];

type Item = string | { ph: string; ltp?: Ltp; credits?: number; opens?: string };
type TabDef = { title: string; items: Item[]; total?: boolean; note?: string };
type ProgramDef = {
  code: string; title: string; type: string; duration: number | null; status?: "draft" | "review" | "published";
  overview?: string; outcomes?: Details; approval?: string; review?: string; tabs: TabDef[];
};

const pe = (n: number): Item => ({ ph: `Professional Elective ${n}`, ltp: "3-0-0", credits: 3 });
const track = "Choose one track. Professional Electives 1 to 3 all come from that track.";
const fe = (n: number): Item => ({ ph: `Free Elective ${n}`, ltp: "3-0-0", credits: 3, opens: "Free Electives" });
const sems = (lists: Item[][]): TabDef[] => lists.map((items, i) => ({ title: `Semester ${i + 1}`, items }));

const cseOutcomes = {
  peo: [
    { code: "PEO1", text: "Graduates build careers in computing or related fields." },
    { code: "PEO2", text: "Graduates continue learning through higher studies and research." },
    { code: "PEO3", text: "Graduates work ethically in teams and society." },
  ],
  po: [
    { code: "PO1", text: "Engineering knowledge" }, { code: "PO2", text: "Problem analysis" },
    { code: "PO3", text: "Design and development of solutions" }, { code: "PO4", text: "Investigation of complex problems" },
    { code: "PO5", text: "Modern tool usage" }, { code: "PO6", text: "The engineer and society" },
  ],
  pso: [
    { code: "PSO1", text: "Design efficient software using data structures and algorithms." },
    { code: "PSO2", text: "Build intelligent systems with data and machine learning." },
  ],
};

const programs: ProgramDef[] = [
  {
    code: "23BTECH-CSE", title: "B.Tech Computer Science and Engineering", type: "UG", duration: 4,
    approval: "Academic Council, 12 May 2023", outcomes: cseOutcomes,
    overview: "A four-year program in computer science with a strong base in mathematics, systems and artificial intelligence.\n\n- 8 semesters\n- 3 professional electives from one track: Artificial Intelligence, Cyber Security, Data Science, or Cloud and Systems\n- 1 free elective\n- Final semester project",
    tabs: [
      ...sems([
        ["19MA101", "19PH101", "19EN101", "19CS101", "19ME101", "19HU101", "19PE101"],
        ["19MA102", "19CY101", "19EE101", "23CS201", "23TMP-01"],
        ["23CS202", "23MA201", "23CS203", "23CS204"],
        ["23CS301", "23CS302", "23CS303", "23HU301"],
        ["23CS315", "23AI301", "23MG301", pe(1)],
        ["23CS401", "23CS402", pe(2), pe(3)],
        [fe(1), { ph: "Internship", ltp: "0-0-6", credits: 3 }],
        ["23CS499"],
      ]),
      { title: "Elective Artificial Intelligence", total: false, note: track, items: ["23AI302", "23AI303", "23AI304", "23AI305"] },
      { title: "Elective Cyber Security", total: false, note: track, items: ["23CS412", "23CS413", "23CS415", "23CS416"] },
      { title: "Elective Data Science", total: false, note: track, items: ["23DS511", "23DS512", "23CS417"] },
      { title: "Elective Cloud and Systems", total: false, note: track, items: ["23CS411", "23CS421", "23CS422"] },
      { title: "Free Electives", total: false, note: "Any one, including courses from other programs.", items: ["23HU311", "23HU312", "23MG311", "23CS414"] },
    ],
  },
  {
    code: "19BTECH-CSE", title: "B.Tech Computer Science and Engineering", type: "UG", duration: 4, approval: "Academic Council, 3 June 2019",
    overview: "Syllabus for students who joined from 2019 to 2022.",
    tabs: [
      ...sems([
        ["19MA101", "19PH101", "19EN101", "19CS101", "19ME101", "19HU101", "19PE101"],
        ["19MA102", "19CY101", "19EE101", "19CS203"],
        ["19CS201", "19CS202", "19CS204"],
        ["19CS301", "19CS302", "19CS303", "19CS306"],
        ["19CS305", pe(1)],
        ["19CS401", "19CS402", pe(2)],
        [pe(3)],
        ["19CS499"],
      ]),
      { title: "Electives", total: false, note: "Professional Electives 1 to 3 come from this list.", items: ["19CS411", "19CS412", "19CS413", "19CS414"] },
    ],
  },
  {
    code: "27BTECH-CSE", title: "B.Tech Computer Science and Engineering", type: "UG", duration: 4, status: "review",
    overview: "Proposed syllabus for students joining from 2027. Waiting for review.",
    tabs: [
      ...sems([
        ["19MA101", "19PH101", "19EN101", "19CS101", "19ME101", "19HU101", "19PE101"],
        ["19MA102", "19CY101", "19EE101", "23CS201", "23TMP-01"],
        ["23CS202", "23MA201", "23CS203", "23CS204"],
        ["23CS301", "23CS302", "23CS303", "23HU301"],
        ["23CS315", "23AI301", "23MG301", pe(1)],
        ["23CS401", "27AI310", pe(2)],
        [fe(1), { ph: "Internship", ltp: "0-0-6", credits: 3 }],
        ["23CS499"],
      ]),
      { title: "Elective Artificial Intelligence", total: false, note: track, items: ["23AI302", "23AI303", "23AI304"] },
      { title: "Elective Cyber Security", total: false, note: track, items: ["23CS412", "23CS413", "23CS415"] },
      { title: "Free Electives", total: false, items: ["23HU311", "23HU312", "23MG311"] },
    ],
  },
  {
    code: "23BTECH-ECE", title: "B.Tech Electronics and Communication Engineering", type: "UG", duration: 4, approval: "Academic Council, 12 May 2023",
    tabs: [
      ...sems([
        ["19MA101", "19PH101", "19EN101", "19CS101", "19ME101", "19HU101"],
        ["19MA102", "19CY101", "19EE101", "23EC203"],
        ["23EC201", "23EC202", "23MA201"],
        ["23EC301", "23EC302", "23EC303"],
        ["23EC304", pe(1)],
        ["23EC401", "23EC402", pe(2)],
        [fe(1)],
        ["23EC499"],
      ]),
      { title: "Elective Embedded and RF", total: false, note: "Choose one track. Professional Electives 1 and 2 both come from that track.", items: ["23EC411", "23EC412"] },
      { title: "Elective Computing", total: false, note: "Choose one track. Professional Electives 1 and 2 both come from that track.", items: ["23CS202", "23AI301", "23CS413"] },
      { title: "Free Electives", total: false, items: ["23HU311", "23MG311"] },
    ],
  },
  {
    code: "21BCA", title: "Bachelor of Computer Applications", type: "UG", duration: 3,
    tabs: sems([
      ["21CA101", "21CA102", "19EN101"], ["21CA103", "21CA201"], ["21CA202", "21CA203"],
      ["21CA301"], ["21CA302", "19HU101"], ["21CA399"],
    ]),
  },
  {
    code: "24BCA", title: "Bachelor of Computer Applications", type: "UG", duration: 3,
    overview: "Revised in 2024 with full stack, Python and cloud.",
    tabs: sems([
      ["21CA101", "21CA102", "19EN101"], ["21CA103", "21CA201"], ["24CA202", "21CA203"],
      ["24CA301", "21CA301"], ["24CA302", "19HU101"], ["21CA399"],
    ]),
  },
  {
    code: "22IMSC-PHY", title: "Integrated M.Sc Physics", type: "Integrated", duration: 5,
    tabs: [
      ...sems([
        ["22PH101", "22PH102", "19MA101", "19EN101"], ["22PH201", "19MA102"], ["22PH202", "22PH301"], ["22PH302"],
        ["22PH401", "22PH402"], ["22PH501", "22PH502"], ["22PH601", "22PH602"], ["22PH701", "22PH702"],
        ["22PH801", { ph: "Physics Elective", ltp: "3-0-0", credits: 3, opens: "Electives" }], ["22PH901", "22PH902", "22PH999"],
      ]),
      { title: "Electives", total: false, items: ["22PH802", "23AI301"] },
    ],
  },
  {
    code: "23MTECH-DS", title: "M.Tech Data Science", type: "PG", duration: 2,
    tabs: [
      ...sems([
        ["23DS501", "23DS502", "23MA201"], ["23DS503", "23DS504", "23AI301", { ph: "Elective", ltp: "3-0-0", credits: 3, opens: "Electives" }],
        ["23DS599"], [{ ph: "Dissertation (continued)", ltp: "0-0-0", credits: 0 }],
      ]),
      { title: "Electives", total: false, items: ["23DS511", "23DS512", "23AI302", "23AI303"] },
    ],
  },
  {
    code: "26MTECH-DS", title: "M.Tech Data Science and AI", type: "PG", duration: 2, status: "draft",
    review: "Please add the electives list before sending it again.",
    tabs: sems([["23DS501", "23DS502", "23MA201"], ["23DS503", "23AI301"]]),
  },
  {
    code: "22MBA", title: "Master of Business Administration", type: "PG", duration: 2,
    tabs: [
      { title: "Trimester 1", items: ["22MB101", "22MB102", "22MB103"] },
      { title: "Trimester 2", items: ["22MB104", "22MB105", "22MB106"] },
      { title: "Trimester 3", items: ["22MB201", "22MB202", "22MB390"] },
      { title: "Trimester 4", items: ["22MB203", "22MB204"] },
      { title: "Trimester 5", items: ["22MB301", { ph: "Elective 1", ltp: "3-0-0", credits: 3, opens: "Electives" }] },
      { title: "Trimester 6", items: ["22MB302", { ph: "Elective 2", ltp: "3-0-0", credits: 3, opens: "Electives" }] },
      { title: "Electives", total: false, items: ["22MB311", "22MB312", "22MB313"] },
    ],
  },
  {
    code: "25MBA", title: "Master of Business Administration", type: "PG", duration: 2,
    tabs: [
      { title: "Trimester 1", items: ["22MB101", "22MB102", "22MB103"] },
      { title: "Trimester 2", items: ["22MB104", "22MB105", "22MB106"] },
      { title: "Trimester 3", items: ["22MB201", "22MB202", "22MB390"] },
      { title: "Trimester 4", items: ["22MB203", "25MB204"] },
      { title: "Trimester 5", items: ["22MB301", { ph: "Elective 1", ltp: "3-0-0", credits: 3, opens: "Electives" }] },
      { title: "Trimester 6", items: ["22MB302", { ph: "Elective 2", ltp: "3-0-0", credits: 3, opens: "Electives" }] },
      { title: "Electives", total: false, items: ["22MB311", "22MB312", "22MB313", "25MB314"] },
    ],
  },
  {
    code: "21BA-ECO", title: "B.A. Economics (yearly)", type: "UG", duration: 3,
    overview: "A yearly program. Courses carry no credits; each year ends with university exams.",
    tabs: [
      { title: "Year 1", items: ["21EC1A", "21EC1B", "21EC1C"] },
      { title: "Year 2", items: ["21EC2A", "21EC2B", "21EC2C"] },
      { title: "Year 3", items: ["21EC3A", "21EC3B", "21EC3C"] },
    ],
  },
  {
    code: "23DIP-MECH", title: "Diploma in Mechanical Engineering", type: "Diploma", duration: 3,
    tabs: [
      { title: "Year 1", items: ["23DM101", "23DM102", "23DM103"] },
      { title: "Year 2", items: ["23DM201", "23DM202", "23DM203"] },
      { title: "Year 3", items: ["23DM301", "23DM302", "23DM399"] },
    ],
  },
  {
    code: "24CERT-DA", title: "Certificate in Data Analytics", type: "Certificate", duration: 0.5,
    tabs: [{ title: "Courses", items: ["24DA001", "24DA002", "24DA003"] }],
  },
  {
    code: "23MINOR-AI", title: "Minor in Artificial Intelligence", type: "Minor", duration: null,
    overview: "Open to B.Tech students of any branch. Take Machine Learning and any three electives.",
    tabs: [
      { title: "Required", items: ["23AI301"] },
      { title: "Electives", total: false, note: "Choose any three.", items: ["23AI302", "23AI303", "23AI304", "23AI305"] },
    ],
  },
];

function marks(kind: CourseOpts["marks"]) {
  if (kind === "theory") return [
    { name: "Midterm", side: "internal", weight: 20, note: "" },
    { name: "Assignments", side: "internal", weight: 30, note: "" },
    { name: "End exam", side: "external", weight: 50, note: "3 hours" },
  ];
  if (kind === "lab") return [
    { name: "Midterm", side: "internal", weight: 20, note: "" },
    { name: "Lab work", side: "internal", weight: 50, note: "" },
    { name: "End exam", side: "external", weight: 30, note: "3 hours" },
  ];
  if (kind === "bad") return [ // adds to 90: blocks publishing until fixed
    { name: "Project", side: "internal", weight: 60, note: "" },
    { name: "End exam", side: "external", weight: 30, note: "" },
  ];
  return undefined;
}

const sampleUsers = [
  { username: "admin@sample.edu", level: "admin" },
  { username: "editor@sample.edu", level: "editor" },
  { username: "maths.editor@sample.edu", level: "editor" },
];

/** Empties every table and loads the sample. Runs in one transaction. */
export async function loadSample(client: pg.Client | pg.PoolClient) {
  await client.query("begin");
  try {
    await client.query("truncate audit_log, tab_item, tab, course_prerequisite, course, program, access restart identity cascade");
    for (const u of sampleUsers) {
      await client.query("insert into access (username, level) values ($1, $2)", [u.username, u.level]);
    }
    const ids = new Map<string, number>();
    for (const [code, title, category, offeredBy, ltp, credits, o = {}] of courses) {
      const [l, t, p] = ltp.split("-").map(Number);
      const details: Details = { ...(o.full ?? {}) };
      if (!o.full && o.marks) details.marks = marks(o.marks);
      const r = await client.query(
        `insert into course (code, title, category, offered_by, l, t, p, credits, credit_type, code_pending, status, details)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
        [code, title, category, offeredBy, l, t, p, credits, o.creditType ?? "graded", o.pending ?? false, o.status ?? "published", details],
      );
      ids.set(code, r.rows[0].id);
    }
    for (const [code, , , , , , o] of courses) {
      if (o?.replaces) await client.query("update course set replaces_id = $1 where id = $2", [ids.get(o.replaces), ids.get(code)]);
      for (const pre of o?.prereq ?? []) {
        if (typeof pre === "string") await client.query("insert into course_prerequisite (course_id, required_id) values ($1, $2)", [ids.get(code), ids.get(pre)]);
        else await client.query("insert into course_prerequisite (course_id, note) values ($1, $2)", [ids.get(code), pre.note]);
      }
    }
    for (const p of programs) {
      const status = p.status ?? "published";
      const r = await client.query(
        `insert into program (code, title, type, duration, status, overview, outcomes, approval_note, review_note, published_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [p.code, p.title, p.type, p.duration, status, p.overview ?? null, p.outcomes ?? {}, p.approval ?? null, p.review ?? null,
          status === "published" ? new Date() : null],
      );
      const programId = r.rows[0].id;
      const tabIds = new Map<string, number>();
      for (const [i, tab] of p.tabs.entries()) {
        const t = await client.query(
          "insert into tab (program_id, title, sort, show_total, note) values ($1,$2,$3,$4,$5) returning id",
          [programId, tab.title, i + 1, tab.total ?? true, tab.note ?? null],
        );
        tabIds.set(tab.title, t.rows[0].id);
      }
      for (const tab of p.tabs) {
        for (const [j, item] of tab.items.entries()) {
          if (typeof item === "string") {
            const courseId = ids.get(item);
            if (!courseId) throw new Error(`Sample: unknown course ${item} in ${p.code}`);
            await client.query("insert into tab_item (program_id, tab_id, sort, course_id) values ($1,$2,$3,$4)", [programId, tabIds.get(tab.title), j + 1, courseId]);
          } else {
            const [l, t, pr] = item.ltp ? item.ltp.split("-").map(Number) : [null, null, null];
            await client.query(
              "insert into tab_item (program_id, tab_id, sort, placeholder, l, t, p, credits, opens_tab_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
              [programId, tabIds.get(tab.title), j + 1, item.ph, l, t, pr, item.credits ?? null, item.opens ? tabIds.get(item.opens) ?? null : null],
            );
          }
        }
      }
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}
