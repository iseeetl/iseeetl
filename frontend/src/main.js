import { createApplication, createStoreAdapters } from './application';
import { startApplication } from './startApplication';
import './applicationStyles';
import { listenForInstall } from './utils/installGuide';

export { createApplication, createStoreAdapters };

listenForInstall();

export const application = createApplication();
export const applicationRuntime = startApplication({ application });
