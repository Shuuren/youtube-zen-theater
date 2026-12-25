type ExtraItem = {
  key: string;
  group: string;
  title: string;
  detail: string;
  hide?: string[];
  probe?: string;
};

type ExtrasCatalog = {
  groups: [string, string][];
  autoplayToggle: string;
  items: ExtraItem[];
};

// eslint-disable-next-line no-var
declare var YUGEN_EXTRAS: ExtrasCatalog | undefined;

// eslint-disable-next-line no-var
declare var yugenExtrasReport: (() => { label: string; found: boolean; required: boolean }[]) | undefined;
