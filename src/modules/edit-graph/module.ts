import type { ForgeModuleDef } from '@/types/module';
import EditGraphComponent from './EditGraphComponent';
import styles from './editGraph.css?inline';

const editGraphModule: ForgeModuleDef = {
    id: 'edit-graph',
    beta: true,
    name: 'Граф правок',
    description: 'Додає граф до панелі історії правок із паралельними гілками, групами полів і деталями кожної правки.',
    styles,
    urlPatterns: [
        'https://hikka.io/*',
        'https://dev.hikka.io/*',
    ],
    enabledByDefault: true,
    persistent: true,
    category: 'content',
    elementSelector: {
        selector: 'body',
        position: 'append',
        hostWidth: 'auto',
        visibleOnly: false,
    },
    component: EditGraphComponent,
    icon: {
        name: 'lucide:git-branch',
        color: '#60a5fa',
    },
};

export default editGraphModule;
