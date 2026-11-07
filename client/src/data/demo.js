export const student = { name: 'Ben Cruz', email: 'ben.cruz@example.com', role: 'Owner' }

export const statuses = ['To do', 'In progress', 'For review', 'Done']

const loginV3 = `export function Login() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    signIn(email);
  }

  return <LoginForm />;
}`

const loginV4 = `export function Login() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    signIn(email);
  }

  return <LoginForm onSubmit={handleSubmit} />;
}`

const tasks = [
  { id: 'SP-12', title: 'Add account settings', assignee: 'Ben Cruz', status: 'To do' },
  { id: 'SP-08', title: 'Build dashboard layout', assignee: 'Ben Cruz', status: 'In progress' },
  { id: 'SP-04', title: 'Fix login validation', assignee: 'Ana Reyes', status: 'For review' },
  { id: 'SP-05', title: 'Write setup notes', assignee: 'Mia Cruz', status: 'Done' },
  { id: 'SP-06', title: 'Set up project styles', assignee: 'Ana Reyes', status: 'Done' },
  { id: 'SP-02', title: 'Create login page', assignee: 'Ben Cruz', status: 'Done' },
  { id: 'SP-03', title: 'Add navigation', assignee: 'Mia Cruz', status: 'Done' },
  { id: 'SP-01', title: 'Create project folder', assignee: 'Ana Reyes', status: 'Done' },
]

export const starterProjects = [
  {
    id: 'school-portal',
    name: 'School Portal',
    description: 'Student portal for sign-in, class updates, and account settings.',
    members: [
      { name: 'Ana Reyes', email: 'ana.reyes@school.edu', role: 'Editor' },
      { name: 'Ben Cruz', email: 'ben.cruz@school.edu', role: 'Owner' },
      { name: 'Mia Cruz', email: 'mia.cruz@school.edu', role: 'Editor' },
    ],
    tasks,
    files: [
      {
        name: 'Login.jsx',
        path: 'src/pages/Login.jsx',
        versions: [
          {
            number: 4,
            content: loginV4,
            author: 'Ana Reyes',
            date: 'Today, 10:42 AM',
            taskId: 'SP-04',
            note: 'Fix login validation',
          },
          {
            number: 3,
            content: loginV3,
            author: 'Ben Cruz',
            date: 'Yesterday',
            note: 'Wire up sign-in',
          },
          {
            number: 2,
            content: 'export function Login() {\n  return <LoginForm />;\n}',
            author: 'Ana Reyes',
            date: 'Mon, 9:12 AM',
            note: 'Create login form',
          },
        ],
      },
      {
        name: 'Dashboard.jsx',
        path: 'src/pages/Dashboard.jsx',
        versions: [
          {
            number: 1,
            content: 'export function Dashboard() {\n  return <main>School Portal</main>;\n}',
            author: 'Ben Cruz',
            date: 'Yesterday',
            taskId: 'SP-08',
            note: 'Build dashboard layout',
          },
        ],
      },
      {
        name: 'theme.css',
        path: 'src/styles/theme.css',
        versions: [
          {
            number: 3,
            content:
              ':root {\n  color-scheme: light dark;\n  font-family: system-ui, sans-serif;\n}',
            author: 'Ana Reyes',
            date: 'Mon, 2:16 PM',
            taskId: 'SP-06',
            note: 'Set up project styles',
          },
        ],
      },
      {
        name: 'README.md',
        path: 'README.md',
        versions: [
          {
            number: 2,
            content:
              '# School Portal\n\nInstall dependencies with npm install.\nRun the project with npm run dev.',
            author: 'Mia Cruz',
            date: 'Yesterday',
            taskId: 'SP-05',
            note: 'Write setup notes',
          },
        ],
      },
      {
        name: 'package.json',
        path: 'package.json',
        versions: [
          {
            number: 1,
            content: '{\n  "name": "school-portal",\n  "private": true\n}',
            author: 'Ben Cruz',
            date: 'Monday',
            note: 'Set up project',
          },
        ],
      },
    ],
    activity: [
      {
        path: 'src/pages/Login.jsx',
        author: 'Ana Reyes',
        action: 'published v4',
        note: 'Fix login validation',
        date: 'Today, 10:42 AM',
      },
      {
        path: 'README.md',
        author: 'Mia Cruz',
        action: 'updated v2',
        note: 'Write setup notes',
        date: 'Yesterday',
      },
      {
        path: 'src/pages/Dashboard.jsx',
        author: 'Ben Cruz',
        action: 'uploaded v1',
        note: 'Build dashboard layout',
        date: 'Yesterday',
      },
      {
        path: 'src/styles/theme.css',
        author: 'Ana Reyes',
        action: 'updated v3',
        note: 'Set up project styles',
        date: 'Mon, 2:16 PM',
      },
    ],
    drafts: [
      {
        id: 'login-demo-draft',
        path: 'src/pages/Login.jsx',
        base: 3,
        taskId: 'SP-04',
        content: loginV4.replace('Enter your email address.', 'Email is required.'),
      },
    ],
  },
]
