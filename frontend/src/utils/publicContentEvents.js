export const PUBLIC_SERVICES_UPDATED_EVENT = 'crprs:public-services-updated';
const PUBLIC_SERVICES_UPDATED_STORAGE_KEY = 'crprs:public-services-updated';

export const notifyPublicServicesUpdated = () => {
  window.dispatchEvent(new Event(PUBLIC_SERVICES_UPDATED_EVENT));
  try {
    localStorage.setItem(PUBLIC_SERVICES_UPDATED_STORAGE_KEY, `${Date.now()}-${Math.random()}`);
  } catch (error) {
    console.error('Unable to notify other tabs that public services changed:', error);
  }
};

export const isPublicServicesUpdatedStorageEvent = (event) =>
  event.key === PUBLIC_SERVICES_UPDATED_STORAGE_KEY;
