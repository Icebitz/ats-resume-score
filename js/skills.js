import { escapeRegExp } from './text.js';

// Format: "Display Name: alias, alias" — when no aliases are given the lowercased name is used.
// Aliases are matched against normalized (lowercased) text with word-ish boundaries;
// spaces in an alias also match hyphens ("machine learning" ~ "machine-learning").
const SPEC = {
  language: [
    'JavaScript: javascript, es6, ecmascript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Swift', 'Objective-C: objective-c, objective c',
    'C++: c++, cpp', 'C#: c#, csharp', 'Rust', 'Ruby', 'PHP', 'Scala', 'Perl', 'Elixir', 'Haskell', 'Dart', 'Lua', 'MATLAB',
    'SQL: sql', 'Bash: bash, shell scripting, shell script', 'PowerShell', 'HTML: html, html5', 'CSS: css, css3', 'Sass: sass, scss',
    'GraphQL', 'Solidity', 'VBA', 'Golang: golang',
  ],
  frontend: [
    'React: react, react.js, reactjs', 'React Native: react native', 'Next.js: next.js, nextjs', 'Vue: vue, vue.js, vuejs',
    'Nuxt: nuxt, nuxt.js', 'Angular: angular, angularjs', 'Svelte', 'Redux', 'jQuery', 'Tailwind: tailwind, tailwindcss',
    'Bootstrap', 'Webpack', 'Vite', 'Storybook', 'Accessibility: accessibility, a11y, wcag', 'Responsive design: responsive design, responsive web',
    'Frontend: frontend, front end, front-end', 'Web performance: web performance, core web vitals',
  ],
  backend: [
    'Node.js: node.js, nodejs', 'Express: express.js, expressjs', 'NestJS: nestjs', 'Django', 'Flask', 'FastAPI', 'Spring: spring boot, spring framework, spring mvc',
    'Rails: ruby on rails, rails', 'Laravel', '.NET: .net, dotnet, asp.net', 'REST APIs: rest api, rest apis, restful, rest services',
    'gRPC: grpc', 'Microservices: microservices, microservice, micro-services', 'Backend: backend, back end, back-end',
    'API design: api design', 'Distributed systems: distributed systems', 'System design: system design', 'Event-driven architecture: event-driven, event driven',
    'Kafka: kafka', 'RabbitMQ', 'WebSockets: websocket, websockets',
  ],
  data: [
    'Machine learning: machine learning, ml', 'Deep learning: deep learning', 'NLP: nlp, natural language processing',
    'Computer vision: computer vision', 'LLMs: llm, llms, large language models, large language model', 'Generative AI: generative ai, genai, gen ai',
    'TensorFlow', 'PyTorch', 'scikit-learn: scikit-learn, sklearn, scikit learn', 'Pandas', 'NumPy', 'Spark: spark, pyspark, apache spark',
    'Hadoop', 'Airflow: airflow', 'dbt: dbt', 'ETL: etl, elt', 'Data pipelines: data pipeline, data pipelines', 'Data modeling: data modeling, data modelling',
    'Data warehousing: data warehouse, data warehousing', 'Snowflake', 'BigQuery', 'Redshift', 'Databricks', 'Tableau', 'Power BI: power bi, powerbi',
    'Looker', 'Statistics: statistics, statistical', 'A/B testing: a/b testing, a/b tests, ab testing, experimentation',
    'Data analysis: data analysis, data analytics', 'Data visualization: data visualization, data visualisation', 'R: r programming, rstudio',
    'MLOps: mlops', 'RAG: rag, retrieval augmented generation, retrieval-augmented generation', 'Prompt engineering: prompt engineering',
    'Feature engineering: feature engineering', 'Forecasting: forecasting',
  ],
  cloud: [
    'AWS: aws, amazon web services', 'Azure: azure, microsoft azure', 'GCP: gcp, google cloud, google cloud platform', 'Docker', 'Kubernetes: kubernetes, k8s',
    'Terraform', 'Ansible', 'CI/CD: ci/cd, ci cd, continuous integration, continuous delivery, continuous deployment', 'Jenkins', 'GitHub Actions: github actions',
    'GitLab CI: gitlab ci, gitlab', 'Linux: linux, unix', 'Serverless: serverless, lambda', 'Infrastructure as code: infrastructure as code, iac',
    'Observability: observability, monitoring', 'Prometheus', 'Grafana', 'Datadog', 'SRE: sre, site reliability', 'DevOps: devops', 'Nginx', 'Helm',
    'Cloud architecture: cloud architecture, cloud infrastructure', 'Networking: networking, tcp/ip, dns', 'Git: git',
  ],
  database: [
    'PostgreSQL: postgresql, postgres', 'MySQL', 'SQL Server: sql server, mssql', 'Oracle', 'MongoDB: mongodb, mongo', 'Redis', 'Elasticsearch: elasticsearch, elastic search, opensearch',
    'DynamoDB', 'Cassandra', 'SQLite', 'NoSQL: nosql', 'Database design: database design, schema design',
  ],
  testing: [
    'Unit testing: unit testing, unit tests', 'Test automation: test automation, automated testing, automated tests', 'Jest', 'Cypress', 'Playwright',
    'Selenium', 'pytest: pytest', 'JUnit', 'TDD: tdd, test-driven, test driven', 'End-to-end testing: end-to-end tests, end-to-end testing, e2e', 'QA: qa, quality assurance', 'Integration testing: integration testing, integration tests',
  ],
  mobile: ['iOS: ios', 'Android', 'Flutter', 'SwiftUI', 'Jetpack Compose: jetpack compose', 'Mobile development: mobile development, mobile apps, mobile app'],
  security: [
    'Security: cybersecurity, information security, infosec, application security, appsec', 'OAuth: oauth, oauth2, openid connect, oidc', 'IAM: iam, identity and access management',
    'Penetration testing: penetration testing, pen testing, pentest', 'SOC 2: soc 2, soc2', 'ISO 27001: iso 27001', 'GDPR', 'HIPAA', 'PCI DSS: pci dss, pci',
    'Encryption: encryption, cryptography', 'SIEM', 'Threat modeling: threat modeling, threat modelling', 'Vulnerability management: vulnerability management',
  ],
  design: [
    'Figma', 'Sketch: sketch app', 'Adobe Creative Suite: adobe creative suite, creative cloud', 'Photoshop', 'Illustrator', 'InDesign',
    'UX design: ux, user experience, ux design', 'UI design: ui design, user interface design', 'User research: user research, usability testing, user interviews',
    'Wireframing: wireframing, wireframes', 'Prototyping: prototyping, prototypes', 'Design systems: design system, design systems', 'Interaction design: interaction design',
    'Visual design: visual design', 'Information architecture: information architecture',
  ],
  product: [
    'Product management: product management, product manager', 'Product strategy: product strategy', 'Roadmapping: roadmap, roadmaps, roadmapping',
    'Agile: agile', 'Scrum: scrum', 'Kanban', 'Jira: jira', 'Confluence', 'User stories: user stories, user story', 'PRDs: prd, prds, product requirements',
    'OKRs: okr, okrs', 'KPIs: kpi, kpis', 'Go-to-market: go-to-market, gtm', 'Market research: market research', 'Competitive analysis: competitive analysis',
    'Product analytics: product analytics, amplitude, mixpanel', 'Stakeholder management: stakeholder management, stakeholders', 'Project management: project management, pmp',
    'Program management: program management', 'Requirements gathering: requirements gathering', 'Prioritization: prioritization, prioritisation',
  ],
  marketing: [
    'SEO: seo, search engine optimization', 'SEM: sem, search engine marketing', 'Google Analytics: google analytics, ga4', 'Google Ads: google ads, adwords',
    'Content marketing: content marketing', 'Content strategy: content strategy', 'Email marketing: email marketing', 'Social media: social media',
    'Copywriting: copywriting', 'Brand strategy: brand strategy, branding', 'Marketing automation: marketing automation, marketo, pardot',
    'HubSpot', 'Salesforce: salesforce, sfdc', 'CRM: crm', 'Demand generation: demand generation, demand gen', 'Lead generation: lead generation, lead gen',
    'Performance marketing: performance marketing, paid media, paid social', 'Growth marketing: growth marketing, growth hacking', 'Conversion optimization: conversion rate optimization, cro',
    'Public relations: public relations', 'Event marketing: event marketing',
  ],
  sales: [
    'B2B: b2b sales, b2b', 'B2C: b2c', 'SaaS: saas', 'Account management: account management, account manager', 'Business development: business development',
    'Pipeline management: pipeline management', 'Cold outreach: cold calling, cold outreach, prospecting', 'Negotiation: negotiation, negotiating',
    'Customer success: customer success', 'Enterprise sales: enterprise sales', 'Quota attainment: quota', 'Customer support: customer support, customer service',
  ],
  finance: [
    'Financial modeling: financial modeling, financial modelling', 'Financial analysis: financial analysis', 'FP&A: fp&a, financial planning',
    'Budgeting: budgeting, budget', 'Forecast modeling: forecast model', 'Accounting: accounting', 'GAAP: gaap, us gaap', 'IFRS', 'Audit: audit, auditing',
    'Tax: tax, taxation', 'Accounts payable: accounts payable', 'Accounts receivable: accounts receivable', 'Reconciliation: reconciliation, reconciliations',
    'QuickBooks', 'NetSuite', 'SAP', 'Valuation: valuation', 'CPA: cpa', 'CFA: cfa', 'Risk management: risk management',
  ],
  people: [
    'Recruiting: recruiting, recruitment, talent acquisition', 'Onboarding: onboarding', 'HRIS: hris, workday', 'Employee relations: employee relations',
    'Compensation: compensation and benefits, compensation', 'Performance management: performance management', 'Training: training and development, l&d',
  ],
  operations: [
    'Operations management: operations management', 'Supply chain: supply chain', 'Logistics: logistics', 'Procurement: procurement, purchasing',
    'Inventory management: inventory management, inventory', 'Lean / Six Sigma: lean six sigma, six sigma, lean manufacturing', 'Process improvement: process improvement, continuous improvement',
    'Vendor management: vendor management', 'ERP: erp', 'Compliance: compliance, regulatory',
  ],
  method: [
    'Data-driven decision making: data-driven, data driven', 'Root cause analysis: root cause analysis, rca', 'Technical writing: technical writing, documentation',
    'Code review: code review, code reviews', 'Performance optimization: performance optimization, performance tuning', 'Scalability: scalability, scalable',
    'Software architecture: software architecture, architecture', 'Object-oriented programming: object-oriented, oop', 'Open source: open source, open-source',
  ],
  soft: [
    'Communication: communication, communicator, communicate', 'Leadership: leadership', 'Teamwork: teamwork, team player',
    'Problem solving: problem solving, problem-solving, problem solver', 'Mentoring: mentoring, mentorship, coaching, mentor, mentored', 'Collaboration: collaboration, collaborative',
    'Presentation: presentation, presentations, presenting', 'Time management: time management', 'Attention to detail: attention to detail',
    'Critical thinking: critical thinking', 'Adaptability: adaptability, adaptable', 'Ownership: ownership', 'Customer focus: customer focus, customer-focused, customer obsession',
    'Cross-functional work: cross-functional, cross functional', 'Strategic thinking: strategic thinking, strategic planning', 'Analytical skills: analytical',
    'Decision making: decision making, decision-making', 'Conflict resolution: conflict resolution', 'Written communication: written communication',
  ],
};

// Skills whose short names collide with ordinary words need a case-sensitive pattern on the original text.
const CASE_SENSITIVE = [
  { name: 'Go', cat: 'language', re: /(?<![\w.#+-])Go(?![\w#+-])(?=\s*(?:[,/;)]|and\b|or\b|lang\b|$))/m },
  { name: 'C', cat: 'language', re: /(?<![\w.#+/-])C(?![\w#+-])(?=\s*(?:[,/;)]|$))/m },
  { name: 'Excel', cat: 'data', re: /(?<![\w-])(?:Microsoft |MS )?Excel(?!\s+(?:at|in|with)\b)(?![\w-])/ },
  { name: 'R', cat: 'data', re: /(?<![\w.#+&/-])R(?![\w#+&'-])(?=\s*(?:[,/;)]|$))/m },
];

function aliasToRegex(alias) {
  const body = alias
    .split(/\s+/)
    .map(escapeRegExp)
    .join('[\\s-]+');
  return new RegExp(`(?<![a-z0-9+#])${body}(?![a-z0-9+#]|\\.[a-z0-9])`, 'g');
}

export const SKILLS = [];
for (const [cat, entries] of Object.entries(SPEC)) {
  for (const entry of entries) {
    const [name, aliasStr] = entry.split(/:\s(.+)/);
    const aliases = (aliasStr ? aliasStr.split(/,\s*/) : [name.toLowerCase()]).map((a) => a.trim()).filter(Boolean);
    SKILLS.push({ name, cat, soft: cat === 'soft', patterns: aliases.map(aliasToRegex) });
  }
}
for (const s of CASE_SENSITIVE) {
  SKILLS.push({ name: s.name, cat: s.cat, soft: false, caseSensitive: true, patterns: [new RegExp(s.re.source, s.re.flags.includes('g') ? s.re.flags : s.re.flags + 'g')] });
}

/**
 * Find every skill occurrence in a text.
 * @param {string} original  raw text (used for case-sensitive skills)
 * @param {string} normalized  normalize(original)
 * @returns {Map<string, {skill, ranges: Array<[number, number]>}>}
 */
export function findSkills(original, normalized) {
  const found = new Map();
  for (const skill of SKILLS) {
    const target = skill.caseSensitive ? original : normalized;
    const ranges = [];
    for (const re of skill.patterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(target))) {
        ranges.push([m.index, m.index + m[0].length]);
        if (m[0].length === 0) re.lastIndex++;
      }
    }
    if (ranges.length) found.set(skill.name, { skill, ranges });
  }
  // "React Native" should not also count as plain "React" when that's the only React mention.
  dropShadowed(found, 'React', 'React Native');
  dropShadowed(found, 'Java', 'JavaScript');
  return found;
}

function dropShadowed(found, shortName, longName) {
  const short = found.get(shortName);
  const long = found.get(longName);
  if (!short || !long) return;
  const remaining = short.ranges.filter(([s]) => !long.ranges.some(([ls, le]) => s >= ls && s < le));
  if (remaining.length) short.ranges = remaining;
  else found.delete(shortName);
}
