import type { ForgeModuleDef } from '@/types/module';
import EditGraphComponent from './EditGraphComponent';

const editGraphModule: ForgeModuleDef = {
    id: 'edit-graph',
    name: 'Граф правок',
    description: 'Додає у список правок кнопку з git-подібним графом: лінії, паралельні гілки, послідовність і автори правок.',
    urlPatterns: [
        'https://hikka.io/*',
        'https://dev.hikka.io/*',
    ],
    enabledByDefault: true,
    persistent: true,
    category: 'content',
    elementSelector: {
        selector: 'html',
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
