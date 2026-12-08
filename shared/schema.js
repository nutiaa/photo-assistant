export const tags = ["Свет", "Портрет", "Локация", "Детали"];
export const costDefaults = {
  hours: 2,
  rate: 3500,
  studio: 0,
  travel: 0,
  gear: 0,
  photos: 20,
  retouch: 150,
  discount: 0,
};
const fresh = () => ({
  ideas: [
    {
      id: "demo-1",
      title: "Свет сквозь лепестки",
      description:
        "Поймать утренний свет в цветущем саду. Крупные планы, мягкие тени и ощущение первого тёплого дня.",
      tag: "Свет",
      favorite: false,
      photo: "",
      created: Date.now(),
    },
    {
      id: "demo-2",
      title: "Портрет без позы",
      description:
        "Попросить человека вспомнить любимое место. Снимать между словами — там самые настоящие эмоции.",
      tag: "Портрет",
      favorite: true,
      photo: "",
      created: Date.now(),
    },
    {
      id: "demo-3",
      title: "Тихий лес",
      description:
        "Первые лучи между деревьями. Приглушённые оттенки, движение веток, ощущение маленького секрета.",
      tag: "Локация",
      favorite: false,
      photo: "",
      created: Date.now(),
    },
  ],
  shoots: [],
  tasks: [
    "Камера и объективы",
    "Заряженные аккумуляторы",
    "Карты памяти и запасная карта",
    "Отражатель или вспышка",
    "Референсы и план кадров",
    "Контакты команды и адрес локации",
  ].map((title, i) => ({ id: "task-" + i, title, done: false })),
});

export function createInitialCollection() {
  return { ...fresh(), locations: [], cost: { ...costDefaults }, brief: null };
}
