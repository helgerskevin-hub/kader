// Vervanger voor react-native in de tests. De echte index.js bevat Flow-syntax die Vitest 4 niet kan
// lezen, ook niet als een test hem met vi.mock vervangt. Tests die iets anders nodig hebben mocken
// dit pakket zelf met vi.mock.
export const Platform = { OS: 'android', select: <T>(o: { android?: T; default?: T }) => o.android ?? o.default };
