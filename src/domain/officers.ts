import type { Officer, PlannerState } from "./types";

export type OfficerDraft = {
  rank: string;
  fullName: string;
  position?: string;
  phone?: string;
  label?: string;
  callsign?: string;
  active?: boolean;
};

type OfficerSeed = OfficerDraft & {
  number: number;
};

const OFFICER_SEEDS: OfficerSeed[] = [
  {
    number: 1,
    rank: "Майор",
    fullName: "Уманець Анатолій Анатолійович",
    position: "Командир батальйону управління",
    phone: "0957852507",
    callsign: "Фенікс"
  },
  {
    number: 2,
    rank: "Ст. лейт",
    fullName: "Бахтіяров Кирило Максимович",
    position: "Командир роти зв’язку командного пункту батальйону управління",
    phone: "0936320370",
    callsign: "БІТ"
  },
  {
    number: 3,
    rank: "Майор",
    fullName: "Кравальський Ярослав Миколайович",
    position: "Командир танкового батальйону",
    phone: "0937130534",
    callsign: "Унікум"
  },
  {
    number: 4,
    rank: "Лейтенант",
    fullName: "Коломієць Максим Анатолійович",
    position: "Зам ком. з озброєння мотопіхотного батальйону",
    phone: "0978395813",
    callsign: "Шаман"
  },
  {
    number: 5,
    rank: "Капітан",
    fullName: "Сердечний Ярослав Володимирович",
    position: "Начальник штаба бмз",
    phone: "0976603834",
    callsign: "ЯРИЙ"
  },
  {
    number: 6,
    rank: "Майор",
    fullName: "Перехрест Віталій Володимирович",
    position: "Начальник оперативного відділення",
    phone: "0509659967",
    callsign: "Хакер"
  },
  {
    number: 7,
    rank: "Капітан",
    fullName: "Генералов Максим Гійович",
    position: "Начальник служби НСО",
    phone: "0679224244",
    callsign: "ГЕНЕРАЛ"
  },
  {
    number: 8,
    rank: "Майор",
    fullName: "Бурковець Дмитро Олександрович",
    position: "Начальник штаба батальйону управління",
    phone: "0679532597",
    callsign: "ДИРЕКТОР"
  },
  {
    number: 9,
    rank: "Капітан",
    fullName: "Меркін Сергій Анатолійович",
    position: "Командир батареї, перехоплювач БПЛА",
    phone: "0675585724",
    callsign: "СЕРЖАНТ"
  },
  {
    number: 10,
    rank: "Майор",
    fullName: "Афанасьєв Вадим Юрійович",
    position: "Командир роти механізованого батальйону",
    phone: "0689173775",
    callsign: "Рейн"
  },
  {
    number: 11,
    rank: "Полковник",
    fullName: "Ільченко Олексій Миколайович",
    position: "Командир 1 механізованого батальйону",
    phone: "0672444797",
    callsign: "ДЖЕДАЙ"
  },
  {
    number: 12,
    rank: "Старший лейтенант",
    fullName: "Самоляк Данило Володимирович",
    position: "Командир роти РЕБ",
    phone: "0683790970",
    callsign: "Африка"
  },
  {
    number: 13,
    rank: "Старший лейтенант",
    fullName: "Іванців Андрій Володимирович",
    position: "Командир роти підвозу боєприпасів БМЗ",
    phone: "0984164760",
    callsign: "Ірландець"
  },
  {
    number: 14,
    rank: "Старший лейтенант",
    fullName: "Колодяжний Богдан Вікторович",
    position: "Заступник командира дивізіону з ППП",
    phone: "0990225800",
    callsign: "Коло"
  },
  {
    number: 15,
    rank: "Старший лейтенант",
    fullName: "Руденко Марк Анатолійович",
    position: "Командир ремонтної роти",
    phone: "0979197831",
    callsign: "Маріо"
  },
  {
    number: 16,
    rank: "Старший лейтенант",
    fullName: "Козаченко Віталій Анатолійович",
    position: "Начальник штаба зенітно-ракетного дивізіону",
    phone: "0976843212",
    callsign: "Вжталь"
  },
  {
    number: 17,
    rank: "Майор",
    fullName: "Яковлюк Василь Михайлович",
    position: "Заступник командира дивізіону з тилу",
    phone: "0674785286",
    callsign: "Яків"
  },
  {
    number: 18,
    rank: "Капітан",
    fullName: "Білик Сергій Леонідович",
    position: "Начальник групи персоналу механізованого батальйону",
    phone: "0936411278",
    callsign: "Фенікс1"
  },
  {
    number: 19,
    rank: "Молодший лейтенант",
    fullName: "Копилов Едуард Миколайович",
    position: "Начальник тилу механізованого батальйону",
    phone: "0674076815",
    callsign: "ЕД"
  },
  {
    number: 20,
    rank: "Старший лейтенант",
    fullName: "Литвиненко Олег Леонідович",
    position: "Заступник командира 2 батальйону з ППП",
    phone: "0732219442",
    callsign: "Горіх"
  },
  {
    number: 21,
    rank: "Старший лейтенант",
    fullName: "Васнович Вадим Ігорович",
    position: "Начальник групи персоналу танкового батальйону",
    phone: "0960274925",
    callsign: "Добрий"
  },
  {
    number: 22,
    rank: "Старший лейтенант",
    fullName: "Сікорський Володимир Ілліч",
    position: "Командир 2 механізованої роти 1 механізованого батальйону",
    phone: "0987701642",
    callsign: "Сокира"
  },
  {
    number: 23,
    rank: "Старший лейтенант",
    fullName: "Піценко Андрій Вікторович",
    position: "Заступник командира механізованого батальйону з озброєння",
    phone: "0957660555",
    callsign: "Торнадо"
  },
  {
    number: 24,
    rank: "Майор",
    fullName: "Яковенко Ігор Миколайович",
    position: "Командир мотопіхотного батальйону",
    phone: "0674683358",
    callsign: "Ліон"
  },
  {
    number: 25,
    rank: "Підполковник",
    fullName: "КУЗНЕЦОВ Олександр Альбертович",
    position: "Заступник командира батальйону управління з ППП",
    phone: "0933421138",
    callsign: "Ізмаїл"
  },
  {
    number: 26,
    rank: "Старший лейтенант",
    fullName: "Карась Сергій Олександрович",
    position: "Командир механізованої роти механізованого батальйону",
    phone: "0954914930",
    callsign: "Карась"
  },
  {
    number: 27,
    rank: "Молодший лейтенант",
    fullName: "Войтенко Володимир Олександрович",
    position: "Заступник командира танкового батальйону з ППП",
    phone: "0688754711",
    callsign: "Клевер"
  },
  {
    number: 28,
    rank: "Старший лейтенант",
    fullName: "Каданат Вадим Григорович",
    position: "Заступник командира 2 механізованого батальйону з тилу",
    phone: "0634702730",
    callsign: "Каністра"
  },
  {
    number: 29,
    rank: "Старший лейтенант",
    fullName: "Розумович Віталій Васильович",
    position: "Заступник командира 2 механізованого батальйону з озброєння",
    phone: "0635242146",
    callsign: "Декс"
  },
  {
    number: 30,
    rank: "Майор",
    fullName: "Маслівий Дмитро Анатолійович",
    position: "Заступник командира ремонтно-відновлювального батальйону з ППП",
    phone: "0633147318",
    callsign: "МАРК"
  },
  {
    number: 31,
    rank: "Капітан",
    fullName: "Лутчак Олександр Іванович",
    position: "Начальник групи РЕБ",
    phone: "0956079005",
    callsign: "БІЗОН"
  },
  {
    number: 32,
    rank: "Капітан",
    fullName: "Пустовойт Олександр Михайлович",
    position: "Командир роти зв’язку тилового командного пункту батальйону управління",
    phone: "0974074787",
    callsign: "ЛІТУН"
  },
  {
    number: 33,
    rank: "Майор",
    fullName: "СОБЧЕНКО Дмитро Геннадійович",
    position: "Заступник командира 1 механізованого батальйону з ППП",
    phone: "0973624618",
    callsign: "ДИМ"
  },
  {
    number: 34,
    rank: "Капітан",
    fullName: "Яськов Юрій Миколайович",
    position: "Заступник ком. БМЗ з озброєння",
    phone: "0963703363",
    callsign: "АЛЬМА"
  },
  {
    number: 35,
    rank: "Старший лейтенант",
    fullName: "СКОМОРОХ Павло Юрійович",
    position: "Заступник командира 3 механізованого батальйону з тилу",
    phone: "0505202112",
    callsign: "АНАН"
  }
];

export function formatOfficerLabel(rank: string, fullName: string): string {
  const nameParts = fullName.trim().split(/\s+/).filter(Boolean);
  if (nameParts.length === 0) return rank.trim();
  const [surname, ...names] = nameParts;
  const initials = names.map((name) => `${name[0]}.`).join("");
  return [rank.trim(), surname, initials].filter(Boolean).join(" ");
}

export function formatOfficerContactCopy(officer: Officer): string {
  return [officer.rank, officer.fullName, officer.phone].map((part) => part.trim()).filter(Boolean).join(" ");
}

export function makeOfficerId(label: string, index: number): string {
  return `${index}-${label
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-zа-яіїєґ0-9-]/gi, "")}`;
}

export function createOfficer(input: OfficerDraft, number: number): Officer {
  const rank = input.rank.trim();
  const fullName = input.fullName.trim();
  const label = input.label?.trim() || formatOfficerLabel(rank, fullName) || `Офіцер ${number}`;
  return {
    id: makeOfficerId(label, number),
    number,
    rank,
    fullName,
    position: input.position?.trim() ?? "",
    phone: input.phone?.trim() ?? "",
    label,
    callsign: input.callsign?.trim() ?? "",
    active: input.active ?? true
  };
}

export function addOfficer(state: PlannerState, input: OfficerDraft): PlannerState {
  const nextNumber = Math.max(0, ...state.officers.map((officer) => officer.number)) + 1;
  return {
    ...state,
    officers: [...state.officers, createOfficer(input, nextNumber)],
    updatedAt: new Date().toISOString()
  };
}

export function updateOfficer(state: PlannerState, officerId: string, input: OfficerDraft): PlannerState {
  return {
    ...state,
    officers: state.officers.map((officer) => {
      if (officer.id !== officerId) return officer;
      const rank = input.rank.trim();
      const fullName = input.fullName.trim();
      return {
        ...officer,
        rank,
        fullName,
        position: input.position?.trim() ?? "",
        phone: input.phone?.trim() ?? "",
        callsign: input.callsign?.trim() ?? "",
        label: input.label?.trim() || formatOfficerLabel(rank, fullName) || officer.label
      };
    }),
    updatedAt: new Date().toISOString()
  };
}

export function removeOfficer(state: PlannerState, officerId: string): PlannerState {
  return {
    ...state,
    officers: state.officers.filter((officer) => officer.id !== officerId),
    months: state.months.map((month) => ({
      ...month,
      assignments: month.assignments.map((assignment) =>
        assignment.officerId === officerId
          ? {
              ...assignment,
              officerId: null
            }
          : assignment
      )
    })),
    updatedAt: new Date().toISOString()
  };
}

export const DEFAULT_OFFICERS: Officer[] = OFFICER_SEEDS.map(({ number, ...seed }) => createOfficer(seed, number));
