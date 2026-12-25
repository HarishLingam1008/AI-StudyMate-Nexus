import type { CustomSubject } from '../types/app';

export interface SubjectInfo {
  id: string;
  name: string;
  category: SubjectCategory;
  description: string;
  topics: string[];
  imageKey: 'science' | 'cs' | 'math' | 'editorial';
  starterNotes: string;
  isCustom?: boolean;
}

export type SubjectCategory =
  | 'Science'
  | 'Computer and Technology'
  | 'Mathematics'
  | 'Languages'
  | 'Engineering'
  | 'General Education';

export const SUBJECT_CATEGORIES: SubjectCategory[] = [
  'Science',
  'Computer and Technology',
  'Mathematics',
  'Languages',
  'Engineering',
  'General Education',
];

export const SUBJECT_IMAGES: Record<'science' | 'cs' | 'math', string> = {
  science: '/src/assets/images/subject_science_lab_1797949379178.jpg',
  cs: '/src/assets/images/subject_cs_data_1797949377126.jpg',
  math: '/src/assets/images/subject_math_engineering_1797949380755.jpg',
};

export const HERO_IMAGE = '/src/assets/images/hero_studymate_workspace_1797949378870.jpg';

const makeSubject = (
  id: string,
  name: string,
  category: SubjectCategory,
  description: string,
  topics: string[],
  imageKey: SubjectInfo['imageKey']
): SubjectInfo => ({
  id,
  name,
  category,
  description,
  topics,
  imageKey,
  starterNotes: `${name}: ${description} Key areas include ${topics.join(', ')}.`,
});

export const SUBJECTS: SubjectInfo[] = [
  // SCIENCE
  makeSubject('physics', 'Physics', 'Science', 'Classical mechanics, electromagnetism, optics, thermodynamics, and modern quantum concepts.', ['Kinematics & Newton Laws', 'Energy & Momentum', 'Waves & Optics', 'Electromagnetism', 'Thermodynamics', 'Quantum Basics'], 'science'),
  makeSubject('chemistry', 'Chemistry', 'Science', 'Atomic structure, bonding, stoichiometry, thermodynamics, and organic reaction pathways.', ['Atomic Structure', 'Chemical Bonding', 'Acids, Bases & pH', 'Organic Functional Groups', 'Thermochemistry', 'Electrochemistry'], 'science'),
  makeSubject('biology', 'Biology', 'Science', 'Cell biology, genetics, human physiology, ecology, and evolutionary principles.', ['Cell Structure', 'DNA & Genetics', 'Photosynthesis & Respiration', 'Human Organ Systems', 'Ecology', 'Evolution'], 'science'),
  makeSubject('environmental-science', 'Environmental Science', 'Science', 'Ecosystems, climate systems, biodiversity, sustainable resource management, and pollution control.', ['Ecosystem Dynamics', 'Carbon & Nitrogen Cycles', 'Climate Change', 'Renewable Energy', 'Conservation'], 'science'),
  makeSubject('biotechnology', 'Biotechnology', 'Science', 'Molecular engineering, recombinant DNA, CRISPR techniques, bioinformatics, and bioprocessing.', ['Recombinant DNA', 'PCR & Electrophoresis', 'CRISPR Gene Editing', 'Bioinformatics', 'Microbial Bioprocessing'], 'science'),
  makeSubject('astronomy', 'Astronomy', 'Science', 'Stellar evolution, planetary mechanics, cosmology, observational tools, and exoplanets.', ['Solar System Mechanics', 'Stellar Lifecycle', 'Galaxies & Dark Matter', 'Orbital Dynamics', 'Cosmology'], 'science'),

  // COMPUTER AND TECHNOLOGY
  makeSubject('computer-science', 'Computer Science', 'Computer and Technology', 'Algorithms, data structures, complexity theory, architecture, and software fundamentals.', ['Data Structures', 'Algorithms & Big-O', 'Recursion & DP', 'Graph Theory', 'Computer Architecture'], 'cs'),
  makeSubject('artificial-intelligence', 'Artificial Intelligence', 'Computer and Technology', 'Search strategies, knowledge representation, reasoning, NLP, and intelligent agents.', ['State Space Search', 'Heuristics & A*', 'NLP Fundamentals', 'Transformers & LLMs', 'AI Ethics'], 'cs'),
  makeSubject('machine-learning', 'Machine Learning', 'Computer and Technology', 'Supervised, unsupervised, and reinforcement learning, regularization, and model evaluation.', ['Linear & Logistic Regression', 'Decision Trees & Ensembles', 'Neural Networks', 'Clustering & PCA', 'Bias-Variance Tradeoff'], 'cs'),
  makeSubject('data-analytics', 'Data Analytics', 'Computer and Technology', 'Data preprocessing, exploratory analysis, statistical inference, visualization, and storytelling.', ['Data Preprocessing', 'Exploratory Data Analysis', 'SQL & Aggregation', 'KPI Design', 'Data Visualization'], 'cs'),
  makeSubject('data-science', 'Data Science', 'Computer and Technology', 'End-to-end data pipelines, feature engineering, experimental design, and predictive modeling.', ['Feature Engineering', 'A/B Testing', 'Time Series Forecasting', 'Model Deployment', 'Bayesian Thinking'], 'cs'),
  makeSubject('cybersecurity', 'Cybersecurity', 'Computer and Technology', 'Cryptography, network defense, threat modeling, OWASP vulnerabilities, and zero-trust security.', ['Symmetric & Asymmetric Crypto', 'Authentication & OAuth', 'Web Security (XSS/SQLi)', 'Network Defense', 'Incident Response'], 'cs'),
  makeSubject('computer-networks', 'Computer Networks', 'Computer and Technology', 'OSI/TCP-IP models, routing, DNS, HTTP/TLS protocols, congestion control, and wireless systems.', ['OSI & TCP/IP Layers', 'IPv4/IPv6 Subnetting', 'HTTP & TLS', 'Routing Protocols', 'Congestion Control'], 'cs'),
  makeSubject('dbms', 'Database Management Systems', 'Computer and Technology', 'Relational modeling, normalization, SQL querying, indexing, transactions, and ACID guarantees.', ['ER Modeling', 'Normalization (1NF–BCNF)', 'SQL Joins & Subqueries', 'Indexing & B-Trees', 'Transactions & ACID'], 'cs'),
  makeSubject('operating-systems', 'Operating Systems', 'Computer and Technology', 'Processes, threads, CPU scheduling, memory management, deadlocks, and file systems.', ['Process & Thread Lifecycle', 'CPU Scheduling', 'Deadlocks & Avoidance', 'Virtual Memory & Paging', 'File Systems'], 'cs'),
  makeSubject('programming', 'Programming', 'Computer and Technology', 'Problem-solving patterns, OOP, functional idioms, debugging, and clean maintainable code.', ['Control Flow & Functions', 'Object-Oriented Design', 'Memory & Scope', 'Error Handling', 'Testing Patterns'], 'cs'),
  makeSubject('web-development', 'Web Development', 'Computer and Technology', 'Modern HTML/CSS, JavaScript/TypeScript, React, REST APIs, accessibility, and PWAs.', ['Semantic HTML & CSS Grid', 'JavaScript & Async', 'React Architecture', 'REST APIs', 'Progressive Web Apps'], 'cs'),
  makeSubject('cloud-computing', 'Cloud Computing', 'Computer and Technology', 'Virtualization, containers, serverless compute, IAM, scaling strategies, and reliability.', ['IaaS, PaaS & SaaS', 'Containers & Docker', 'Load Balancing & Scaling', 'Cloud Security & IAM', 'Distributed Storage'], 'cs'),

  // MATHEMATICS
  makeSubject('mathematics', 'Mathematics', 'Mathematics', 'Core mathematical reasoning spanning number theory, equations, functions, and discrete math.', ['Number Theory', 'Functions & Graphs', 'Matrices & Determinants', 'Discrete Structures', 'Proof Techniques'], 'math'),
  makeSubject('algebra', 'Algebra', 'Mathematics', 'Linear equations, polynomials, quadratics, systems, vectors, and linear transformations.', ['Linear Equations', 'Quadratics & Polynomials', 'Factoring', 'Inequalities', 'Vector Spaces & Eigenvalues'], 'math'),
  makeSubject('geometry', 'Geometry', 'Mathematics', 'Euclidean shapes, triangles, circles, coordinate geometry, area, volume, and proofs.', ['Triangle Theorems', 'Circles & Tangents', 'Coordinate Geometry', 'Transformations', 'Solid Geometry'], 'math'),
  makeSubject('statistics', 'Statistics', 'Mathematics', 'Descriptive metrics, distributions, sampling, confidence intervals, and hypothesis testing.', ['Mean, Median & Variance', 'Normal Distribution', 'Sampling Methods', 'Hypothesis Testing', 'Regression Analysis'], 'math'),
  makeSubject('probability', 'Probability', 'Mathematics', 'Combinatorics, conditional probability, Bayes theorem, random variables, and expectations.', ['Permutations & Combinations', 'Conditional Probability', 'Bayes Theorem', 'Binomial & Poisson', 'Expected Value'], 'math'),
  makeSubject('calculus', 'Calculus', 'Mathematics', 'Limits, derivatives, integration, series, multivariable gradients, and differential equations.', ['Limits & Continuity', 'Differentiation Rules', 'Optimization', 'Definite Integration', 'Differential Equations'], 'math'),
  makeSubject('logical-reasoning', 'Logical Reasoning', 'Mathematics', 'Deductive logic, syllogisms, patterns, boolean truth tables, and analytical puzzles.', ['Syllogisms', 'Number & Letter Series', 'Boolean Logic', 'Seating & Ordering', 'Critical Assumptions'], 'math'),

  // LANGUAGES
  makeSubject('english', 'English', 'Languages', 'Academic composition, literary analysis, rhetoric, grammar fluency, and clear expression.', ['Sentence Structure', 'Essay Composition', 'Active & Passive Voice', 'Rhetorical Devices', 'Idioms & Usage'], 'editorial'),
  makeSubject('tamil', 'Tamil', 'Languages', 'Classical and modern Tamil prose, Sangam heritage, Ilakkanam grammar, and translation.', ['Ezhuthu & Sol Ilakkanam', 'Thirukkural Concepts', 'Modern Prose', 'Translation Practice', 'Poetry Analysis'], 'editorial'),
  makeSubject('hindi', 'Hindi', 'Languages', 'Core Hindi grammar, Devanagari reading comprehension, vocabulary, and everyday expression.', ['Sandhi & Samas', 'Tense & Gender Usage', 'Prose Comprehension', 'Idioms & Proverbs', 'Translation'], 'editorial'),
  makeSubject('grammar', 'Grammar', 'Languages', 'Syntax rules, punctuation, tense consistency, modifiers, and clause precision.', ['Parts of Speech', 'Subject-Verb Agreement', 'Tenses & Aspect', 'Clauses & Modifiers', 'Punctuation'], 'editorial'),
  makeSubject('vocabulary', 'Vocabulary', 'Languages', 'Greek/Latin roots, synonyms, contextual nuances, academic collocations, and retention.', ['Root Words & Prefixes', 'Academic Vocabulary', 'Synonyms & Antonyms', 'Context Clues', 'Confusable Words'], 'editorial'),
  makeSubject('reading-comprehension', 'Reading Comprehension', 'Languages', 'Critical reading, main-idea extraction, inference making, and tone evaluation.', ['Main Idea & Theme', 'Author Tone & Purpose', 'Inference Questions', 'Evaluating Arguments', 'Skimming & Scanning'], 'editorial'),

  // ENGINEERING
  makeSubject('mechanical-engineering', 'Mechanical Engineering', 'Engineering', 'Statics, dynamics, strength of materials, fluid mechanics, thermodynamics, and CAD.', ['Statics & Free Body Diagrams', 'Strength of Materials', 'Fluid Mechanics', 'Engineering Thermodynamics', 'Heat Transfer'], 'math'),
  makeSubject('civil-engineering', 'Civil Engineering', 'Engineering', 'Structural analysis, geotechnical soil mechanics, concrete design, surveying, and hydraulics.', ['Structural Loads & Beams', 'Soil Mechanics', 'Concrete Technology', 'Surveying', 'Transportation Engineering'], 'math'),
  makeSubject('electrical-engineering', 'Electrical Engineering', 'Engineering', 'Circuit analysis, AC/DC machines, power systems, transformers, and control theory.', ['Kirchhoff & Thevenin Laws', 'AC Phasors & Resonance', 'Transformers & Motors', 'Power Transmission', 'Control Systems'], 'math'),
  makeSubject('electronics-communication', 'Electronics & Communication', 'Engineering', 'Semiconductors, analog circuits, digital logic, signals and systems, and modulation.', ['Diodes & Transistors', 'Op-Amp Circuits', 'Digital Logic & K-Maps', 'Signals & Fourier', 'Communication Modulation'], 'cs'),
  makeSubject('computer-engineering', 'Computer Engineering', 'Engineering', 'Digital design, microprocessors, embedded systems, pipelining, and hardware-software co-design.', ['RISC Pipelines', 'Cache Hierarchy', 'Microcontrollers', 'Verilog & FPGA Basics', 'Embedded Interrupts'], 'cs'),

  // GENERAL EDUCATION
  makeSubject('general-knowledge', 'General Knowledge', 'General Education', 'World institutions, scientific milestones, geography facts, literature, and civics.', ['World Organizations', 'Major Inventions', 'Indian & World Civics', 'Arts & Literature', 'Sports & Awards'], 'editorial'),
  makeSubject('aptitude', 'Aptitude', 'General Education', 'Quantitative speed math for exams: ratios, percentages, profit/loss, time, and work.', ['Percentages & Ratios', 'Profit, Loss & Interest', 'Time, Speed & Distance', 'Time & Work', 'Data Interpretation'], 'math'),
  makeSubject('reasoning', 'Reasoning', 'General Education', 'Verbal and non-verbal reasoning for competitive exams and structured problem solving.', ['Blood Relations', 'Coding-Decoding', 'Direction Sense', 'Venn Diagrams', 'Data Sufficiency'], 'math'),
  makeSubject('communication-skills', 'Communication Skills', 'General Education', 'Structured presentations, active listening, technical writing, and interview readiness.', ['Active Listening', 'Executive Presentations', 'Business Email Etiquette', 'Conflict Resolution', 'Interview Frameworks'], 'editorial'),
  makeSubject('economics', 'Economics', 'General Education', 'Microeconomics, macroeconomics, elasticity, monetary policy, GDP, and market structures.', ['Supply & Demand', 'Market Structures', 'GDP & Inflation', 'Fiscal & Monetary Policy', 'International Trade'], 'editorial'),
  makeSubject('history', 'History', 'General Education', 'Ancient civilizations, world revolutions, modern geopolitics, and cultural transitions.', ['Ancient Civilizations', 'Industrial Revolution', 'World Wars Overview', 'Freedom Movements', 'Post-1945 World'], 'editorial'),
  makeSubject('geography', 'Geography', 'General Education', 'Physical landforms, climate belts, rivers, demographics, cartography, and natural resources.', ['Plate Tectonics', 'Climate & Monsoons', 'Major Rivers & Deltas', 'Population Geography', 'Resource Distribution'], 'science'),
  makeSubject('business-studies', 'Business Studies', 'General Education', 'Strategy, marketing fundamentals, operations, finance basics, and organizational leadership.', ['Business Strategy', 'Financial Statements', 'Marketing Mix', 'Operations & Supply Chain', 'Entrepreneurship'], 'editorial'),
  makeSubject('current-affairs', 'Current Affairs', 'General Education', 'Science policy, climate agreements, technology governance, and global economic shifts.', ['Global Climate Summits', 'AI & Tech Governance', 'Space Exploration', 'Public Health Initiatives', 'Trade & Economy'], 'editorial'),
];

export function findSubjectById(id: string): SubjectInfo | undefined {
  return SUBJECTS.find((s) => s.id === id);
}

export function customSubjectToSubjectInfo(c: CustomSubject): SubjectInfo {
  const safeCategory: SubjectCategory = (SUBJECT_CATEGORIES as string[]).includes(c.category)
    ? (c.category as SubjectCategory)
    : 'General Education';
  const imageKey: SubjectInfo['imageKey'] =
    safeCategory === 'Science'
      ? 'science'
      : safeCategory === 'Computer and Technology'
        ? 'cs'
        : safeCategory === 'Mathematics' || safeCategory === 'Engineering'
          ? 'math'
          : 'editorial';
  const cleanDescription =
    c.description.trim() || `Personalized study subject with ${c.topics.length} topic(s).`;
  return {
    id: c.id,
    name: c.name,
    category: safeCategory,
    description: cleanDescription,
    topics: c.topics,
    imageKey,
    starterNotes:
      (c.notes || '').trim() ||
      `${c.name}: ${cleanDescription} Key topics include ${c.topics.join(', ')}.`,
    isCustom: true,
  };
}
