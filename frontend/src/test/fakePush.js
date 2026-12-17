// A browser with push: Notification, PushManager and serviceWorker, none of which jsdom has.

export const PUBLIC_KEY = "AQID-_8"; // bytes 1 2 3 251 255
export const KEY_BYTES = [1, 2, 3, 251, 255];

export function installFakePush({ permission = "default", answer = "granted", subscribed = false, key = KEY_BYTES } = {}) {
  const fake = { shown: [], listeners: {}, subscription: null };

  const makeSubscription = (bytes, endpoint) => {
    const subscription = {
      endpoint,
      options: { applicationServerKey: Uint8Array.from(bytes).buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: jest.fn(async () => {
        if (fake.subscription === subscription) fake.subscription = null;
        return true;
      }),
    };
    return subscription;
  };
  if (subscribed) fake.subscription = makeSubscription(key, "https://push.example/old");

  fake.pushManager = {
    getSubscription: jest.fn(async () => fake.subscription),
    subscribe: jest.fn(async ({ applicationServerKey }) => {
      fake.subscription = makeSubscription(applicationServerKey, "https://push.example/new");
      return fake.subscription;
    }),
  };
  const registration = { pushManager: fake.pushManager, getNotifications: async () => fake.shown };
  fake.serviceWorker = {
    register: jest.fn(async () => registration),
    getRegistration: jest.fn(async () => registration),
    ready: Promise.resolve(registration),
    addEventListener: (name, listener) => { fake.listeners[name] = listener; },
    removeEventListener: (name) => { delete fake.listeners[name]; },
  };
  fake.Notification = {
    permission,
    requestPermission: jest.fn(async () => {
      if (fake.Notification.permission === "default") fake.Notification.permission = answer;
      return fake.Notification.permission;
    }),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: fake.serviceWorker, configurable: true });
  window.PushManager = function PushManager() {};
  window.Notification = fake.Notification;
  return fake;
}

export function removeFakePush() {
  delete navigator.serviceWorker;
  delete window.PushManager;
  delete window.Notification;
}
