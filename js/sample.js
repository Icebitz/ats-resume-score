export const SAMPLE_JD = `Senior Frontend Engineer

About Northwind
Northwind builds scheduling software used by 4,000 clinics. Our product team is small, senior, and ships weekly.

What you'll do
- Build and maintain customer-facing features in React and TypeScript
- Own our design system and component library in partnership with design
- Improve web performance and accessibility across the app
- Work with backend engineers on GraphQL API design
- Mentor other engineers through code review and pairing

Requirements
- 5+ years of professional experience in frontend development
- Expert knowledge of React, TypeScript, HTML and CSS
- Experience with state management (Redux or similar) and GraphQL
- Strong understanding of accessibility (WCAG) and web performance
- Experience writing unit tests with Jest and end-to-end tests with Cypress or Playwright
- Bachelor's degree in Computer Science or equivalent experience

Nice to have
- Experience with Next.js and server-side rendering
- Familiarity with CI/CD pipelines and AWS
- Experience in healthcare or scheduling software`;

export const SAMPLE_RESUME = `Jordan Lee
Frontend Engineer
jordan.lee@email.com | (555) 201-7788 | linkedin.com/in/jordanlee | Portland, OR

Summary
Results-driven frontend engineer with a proven track record of delivering seamless, cutting-edge user experiences in today's fast-paced digital landscape. Passionate about leveraging modern technologies to drive meaningful impact.

Experience
Frontend Engineer, Brightpath Health — Mar 2021 – Present
- Spearheaded the migration of a legacy jQuery dashboard to React and TypeScript, ensuring a seamless experience for clinicians.
- Cut median page load from 4.1s to 1.6s by code-splitting routes and lazy-loading charts.
- Built a shared component library of 40+ components used by 3 product teams.
- Responsible for fixing bugs and helping with releases.
- Orchestrated cross-functional collaboration with design, product, and QA, fostering a culture of innovation.

Software Developer, Lumen Retail — Jun 2018 – Feb 2021
- Developed checkout features in React and Redux for a store doing $12M in annual online sales.
- Wrote Jest unit tests that raised coverage from 35% to 78%.
- Worked on the REST API integration with the payments team.
- Leveraged robust testing strategies to bolster code quality — showcasing a meticulous commitment to excellence.

Education
B.S. in Computer Science, Oregon State University, 2018

Skills
JavaScript, TypeScript, React, Redux, HTML, CSS, Sass, Jest, Webpack, Git, Figma`;

const BACKEND_JD = `Backend Engineer

About Harbor
Harbor runs billing software for independent clinics. The team is small and ships weekly.

What you'll do
- Design and maintain services in Python and PostgreSQL
- Build REST APIs used by the billing app
- Improve reliability of the payment workers
- Review code and keep CI/CD pipelines healthy

Requirements
- 4+ years of backend development
- Strong Python and PostgreSQL
- Experience with REST APIs, Docker, and AWS
- Bachelor's degree or equivalent experience`;

const BACKEND_RESUME = `Priya Shah
Backend Engineer
priya.shah@email.com | (555) 014-2281 | Seattle, WA

Summary
Backend engineer who likes plain services and boring deploys.

Experience
Backend Engineer, Harbor Ledger — Apr 2021 – Present
- Built the claims API in Python and PostgreSQL, handling 18k invoices a day.
- Cut failed payment jobs from 6% to 1.4% by retrying on the queue with idempotency keys.
- Moved 12 services into Docker and deployed them with GitHub Actions.
- Responsible for the on-call rotation and writing runbooks.

Software Engineer, Northline — Jul 2018 – Mar 2021
- Developed internal REST endpoints in Python for a warehouse team of 40 people.
- Wrote pytest coverage for the billing module, from 22% to 71%.

Education
B.S. in Computer Science, University of Washington, 2018

Skills
Python, PostgreSQL, REST, Docker, Git, Linux`;

const ANALYST_JD = `Data Analyst

About Fieldnote
Fieldnote sells scheduling tools to school districts.

What you'll do
- Build dashboards in SQL and Tableau
- Track activation, retention, and support volume
- Partner with product on experiment readouts
- Document metric definitions for the team

Requirements
- 3+ years of analytics experience
- Strong SQL
- Experience with Tableau or Looker and Excel
- Comfort explaining numbers to non-analysts
- Bachelor's degree`;

const ANALYST_RESUME = `Chris Alvarez
Data Analyst
chris.alvarez@email.com | (555) 019-4402 | Austin, TX

Summary
Analyst who writes the query before the slide.

Experience
Data Analyst, Fieldnote — Jan 2022 – Present
- Built a Tableau workbook for 90 school districts, replacing a weekly Excel pack that took 6 hours.
- Defined the activation metric in SQL and cut disputed numbers in the Monday review from 8 tickets to 1.
- Reported a pricing test that lifted paid conversion from 11% to 14% over 6 weeks.

Operations Analyst, Mesa Clinics — Jun 2019 – Dec 2021
- Tracked appointment no-shows in SQL and Excel for 14 clinics.
- Automated a Monday census file, saving coordinators about 3 hours a week.

Education
B.A. in Economics, University of Texas, 2019

Skills
SQL, Excel, Tableau, Python`;

export const EXAMPLES = [
  { id: 'frontend', label: 'Frontend engineer', resume: SAMPLE_RESUME, jd: SAMPLE_JD },
  { id: 'backend', label: 'Backend engineer', resume: BACKEND_RESUME, jd: BACKEND_JD },
  { id: 'analyst', label: 'Data analyst', resume: ANALYST_RESUME, jd: ANALYST_JD },
];
