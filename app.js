const STORAGE_KEY = 'pulseboard_tasks_v1';
const THEME_KEY = 'pulseboard_theme_v1';

const DEFAULT_TASKS = [
  {
    id: 't1',
    title: 'Diseñar arquitectura de componentes',
    desc: 'Definir estructura modular y estados del tablero.',
    priority: 'high',
    status: 'done',
  },
  {
    id: 't2',
    title: 'Configurar despliegue en GitHub Pages',
    desc: 'Publicar rama main y validar URL pública.',
    priority: 'medium',
    status: 'doing',
  },
  {
    id: 't3',
    title: 'Agregar filtros por prioridad',
    desc: 'Permitir búsqueda instantánea y filtrado por nivel.',
    priority: 'low',
    status: 'todo',
  },
];

let tasks = loadTasks();

const lists = {
  todo: document.getElementById('listTodo'),
  doing: document.getElementById('listDoing'),
  done: document.getElementById('listDone'),
};

const searchInput = document.getElementById('searchInput');
const priorityFilter = document.getElementById('priorityFilter');
const themeToggle = document.getElementById('themeToggle');
const newTaskBtn = document.getElementById('newTaskBtn');
const taskModal = document.getElementById('taskModal');
const taskForm = document.getElementById('taskForm');
const closeModal = document.getElementById('closeModal');
const cancelModal = document.getElementById('cancelModal');

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [...DEFAULT_TASKS];
  } catch {
    return [...DEFAULT_TASKS];
  }
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function applySavedTheme() {
  if (localStorage.getItem(THEME_KEY) === 'light') {
    document.body.classList.add('light');
  }
}

themeToggle.addEventListener('click', () => {
  document.body.classList.toggle('light');
  localStorage.setItem(
    THEME_KEY,
    document.body.classList.contains('light') ? 'light' : 'dark'
  );
});

function openTaskModal(task = null) {
  document.getElementById('modalTitle').textContent = task ? 'Editar tarea' : 'Nueva tarea';
  document.getElementById('taskId').value = task ? task.id : '';
  document.getElementById('taskTitle').value = task ? task.title : '';
  document.getElementById('taskDesc').value = task ? task.desc : '';
  document.getElementById('taskPriority').value = task ? task.priority : 'medium';
  document.getElementById('taskStatus').value = task ? task.status : 'todo';
  taskModal.showModal();
}

newTaskBtn.addEventListener('click', () => openTaskModal());
closeModal.addEventListener('click', () => taskModal.close());
cancelModal.addEventListener('click', () => taskModal.close());

taskForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('taskId').value;
  const title = document.getElementById('taskTitle').value.trim();
  const desc = document.getElementById('taskDesc').value.trim();
  const priority = document.getElementById('taskPriority').value;
  const status = document.getElementById('taskStatus').value;

  if (!title) return;

  if (id) {
    tasks = tasks.map((t) => (t.id === id ? { ...t, title, desc, priority, status } : t));
  } else {
    tasks.unshift({
      id: `t_${Date.now()}`,
      title,
      desc,
      priority,
      status,
    });
  }

  saveTasks();
  render();
  taskModal.close();
});

function moveTask(id, nextStatus) {
  tasks = tasks.map((t) => (t.id === id ? { ...t, status: nextStatus } : t));
  saveTasks();
  render();
}

function deleteTask(id) {
  tasks = tasks.filter((t) => t.id !== id);
  saveTasks();
  render();
}

function createTaskCard(task) {
  const card = document.createElement('article');
  card.className = 'task-card';
  card.draggable = true;

  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', task.id);
  });

  const priorityLabel = { high: 'Alta', medium: 'Media', low: 'Baja' }[task.priority] || 'Media';

  card.innerHTML = `
    <div class="task-top">
      <div class="task-title"></div>
      <span class="badge badge-${task.priority}">${priorityLabel}</span>
    </div>
    <p class="task-desc"></p>
    <div class="task-footer">
      <div class="task-actions">
        ${task.status !== 'todo' ? '<button class="icon-btn" data-move="todo">← Por hacer</button>' : ''}
        ${task.status !== 'doing' ? '<button class="icon-btn" data-move="doing">En progreso</button>' : ''}
        ${task.status !== 'done' ? '<button class="icon-btn" data-move="done">✓ Listo</button>' : ''}
      </div>
      <div class="task-actions">
        <button class="icon-btn" data-edit>Editar</button>
        <button class="icon-btn" data-del>Eliminar</button>
      </div>
    </div>
  `;

  card.querySelector('.task-title').textContent = task.title;
  card.querySelector('.task-desc').textContent = task.desc || 'Sin descripción';

  card.querySelectorAll('[data-move]').forEach((btn) => {
    btn.addEventListener('click', () => moveTask(task.id, btn.dataset.move));
  });
  card.querySelector('[data-edit]').addEventListener('click', () => openTaskModal(task));
  card.querySelector('[data-del]').addEventListener('click', () => deleteTask(task.id));

  return card;
}

document.querySelectorAll('.column').forEach((col) => {
  col.addEventListener('dragover', (e) => e.preventDefault());
  col.addEventListener('drop', (e) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    if (id) moveTask(id, col.dataset.status);
  });
});

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const priority = priorityFilter.value;

  const filtered = tasks.filter((t) => {
    const matchesQuery =
      !query ||
      t.title.toLowerCase().includes(query) ||
      (t.desc && t.desc.toLowerCase().includes(query));
    const matchesPriority = priority === 'all' || t.priority === priority;
    return matchesQuery && matchesPriority;
  });

  Object.values(lists).forEach((el) => (el.innerHTML = ''));

  const counts = { todo: 0, doing: 0, done: 0 };
  filtered.forEach((t) => {
    counts[t.status] = (counts[t.status] || 0) + 1;
    lists[t.status]?.appendChild(createTaskCard(t));
  });

  document.getElementById('statTotal').textContent = tasks.length;
  document.getElementById('statTodo').textContent = tasks.filter((t) => t.status === 'todo').length;
  document.getElementById('statDoing').textContent = tasks.filter((t) => t.status === 'doing').length;
  document.getElementById('statDone').textContent = tasks.filter((t) => t.status === 'done').length;

  document.getElementById('countTodo').textContent = counts.todo;
  document.getElementById('countDoing').textContent = counts.doing;
  document.getElementById('countDone').textContent = counts.done;
}

searchInput.addEventListener('input', render);
priorityFilter.addEventListener('change', render);

applySavedTheme();
render();
