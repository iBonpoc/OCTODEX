/**
 * Витрина дизайн-системы (#1093): Настройки → «Дизайн-система». The registry is what the guard in designSystem.test.ts
 * reads — a UI component or a token group that is not here turns the checks red, so the showcase cannot fall behind.
 * Rule of the founder (11.11.2026): any change to GORIX-DS.md, the tokens or src/ui/** changes the showcase in the
 * same PR, and the PR says «Проверить в витрине: Настройки → Дизайн-система → <раздел> — что сделать, что увидеть».
 */
import type { DictKey } from "@/i18n";
import type { IconKey } from "@/ui/primitives";

/**
 * One screen of the showcase = one row of its first screen (#1150: a list of sections, each its own screen).
 * `ds` is the GORIX-DS.md section the screen is about, shown on the row.
 */
export interface ShowcaseScreen {
  id: string;
  title: DictKey;
  hint: DictKey;
  icon: IconKey;
  ds: string;
  /** «где в приложении»: the screens where this is seen */
  where: DictKey;
  /** not a row of the list (the address still works). #2745: the token screens are rows again (founder 25.11, #2744) */
  hidden?: boolean;
  /** the group of the list's first screen (#2745): the tokens first, then the parts made of them */
  group?: "tokens";
}

export interface ShowcaseSection {
  /** testID suffix: `showcase-<id>` */
  id: string;
  /** which screen of the showcase shows it (ShowcaseScreen.id) */
  screen: string;
  /** the GORIX-DS.md section the samples belong to, «§14.1» — the guard checks the heading exists */
  ds: string;
  title: DictKey;
  /** groups of `tokens` (packages/design-tokens) this section draws, live */
  tokenGroups: string[];
  /** exported components of src/ui/** this section shows */
  components: string[];
}

/** the rows of the showcase's first screen, in the order of the founder's list (#1093 comment 12.11.2026) */
export const SCREENS: ShowcaseScreen[] = [
  // #2745: the tokens first — the still ones (colour, text, spacing), then motion
  { id: "base", title: "ds.scr.base", hint: "ds.scr.baseHint", icon: "eye", ds: "§3–§4", where: "ds.where.base", group: "tokens" },
  { id: "spacing", title: "ds.sec.layout", hint: "ds.scr.spacingHint", icon: "ruler", ds: "§5", where: "ds.where.spacing", group: "tokens" },
  { id: "motion", title: "ds.sec.motion", hint: "ds.scr.motionHint", icon: "stopwatch", ds: "§14", where: "ds.where.motion", group: "tokens" },
  { id: "buttons", title: "ds.scr.buttons", hint: "ds.scr.buttonsHint", icon: "cursor", ds: "§7", where: "ds.where.buttons" },
  { id: "selectors", title: "ds.sec.selectors", hint: "ds.scr.selectorsHint", icon: "sliders", ds: "§9", where: "ds.where.selectors" },
  { id: "windows", title: "ds.sec.windows", hint: "ds.scr.windowsHint", icon: "copy", ds: "§10", where: "ds.where.windows" },
  { id: "notices", title: "ds.scr.notices", hint: "ds.scr.noticesHint", icon: "bell", ds: "§15", where: "ds.where.notices" },
  { id: "choice", title: "ds.scr.choice", hint: "ds.scr.choiceHint", icon: "check", ds: "§9", where: "ds.where.choice" },
  { id: "fields", title: "ds.scr.fields", hint: "ds.scr.fieldsHint", icon: "pencil", ds: "§9", where: "ds.where.fields" },
  { id: "rows", title: "ds.scr.rows", hint: "ds.scr.rowsHint", icon: "note", ds: "§8.3", where: "ds.where.rows" },
  { id: "haptics", title: "ds.scr.haptics", hint: "ds.scr.hapticsHint", icon: "phone", ds: "§15.6", where: "ds.where.haptics" },
  { id: "brand", title: "ds.brand.title", hint: "ds.scr.brandHint", icon: "star", ds: "§18.2", where: "ds.where.brand" },
  // #2350: the «Тонкие острые» set — every icon, normal and selected
  { id: "icons", title: "ds.scr.icons", hint: "ds.scr.iconsHint", icon: "layers", ds: "§18.1", where: "ds.where.icons" },
  // «Детали экранов»: the shared parts of the five templates, as the app's screens use them (#3571: «как есть», no prototypes)
  { id: "parts", title: "ds.scr.proto", hint: "ds.scr.protoHint", icon: "template", ds: "§12.11", where: "ds.where.proto" },
];

export const SECTIONS: ShowcaseSection[] = [
  { id: "windows", screen: "windows", ds: "§10", title: "ds.sec.windows", tokenGroups: [], components: ["Sheet", "SheetScroll", "HelpButton", "ConfirmDialog", "DocViewerHost", "WhyNotSheet", "SheetFooter"] },
  { id: "selectors", screen: "selectors", ds: "§9", title: "ds.sec.selectors", tokenGroups: [], components: ["ViewTabs", "ViewSwitch", "ScrollFadeRow", "Stepper", "ReadOnly", "SelectField", "PickerSheet", "LeadingMark", "ColorField", "FieldError", "Anchored"] },
  { id: "checklist", screen: "choice", ds: "§9", title: "ds.chk.title", tokenGroups: [], components: ["ChecklistProgress", "CheckList"] },
  { id: "arc-picker", screen: "selectors", ds: "§9б.6а", title: "ds.arc.title", tokenGroups: [], components: ["ArcColorPicker", "FullscreenOverlay"] },
  { id: "choice", screen: "choice", ds: "§9", title: "ds.scr.choice", tokenGroups: [], components: ["OptionRow", "OptionRows", "OptionTiles", "CheckMark", "ToggleRow", "Toggle", "PctUsdField", "MultiValueField", "ActionRow", "MetaLine", "FactLine", "SumRow", "TitledCard", "TitledCardRow", "StatusChip", "DoneCircle", "DoneMark", "FracKeys", "Slider", "PhotoCrop"] },
  // #3388 (founder «да» 02.12.2026, #3429): the rows of choice windows — a value (ChoiceList) and do-now actions (ActionList)
  { id: "choice-windows", screen: "choice", ds: "§9в", title: "ds.cw.title", tokenGroups: [], components: ["ChoiceRow", "ChoiceList", "ChoiceGroup", "ActionList", "PeopleField", "PeoplePicker", "StatusMenu"] },
  { id: "fields", screen: "fields", ds: "§9", title: "ds.scr.fields", tokenGroups: [], components: ["RequiredMark", "FieldHint", "NumberField", "NumberBar", "TextField", "FieldGroup", "FormMain", "DateField", "FieldRow"] },
  { id: "buttons", screen: "buttons", ds: "§7", title: "ds.scr.buttons", tokenGroups: [], components: ["Button", "IconButton", "Press", "ActionBar", "CardBar", "ButtonPair", "ButtonRow", "UnsavedAsk", "UnsavedAskSheet", "SummaryPlate", "PlateStat", "Toolbar", "ToolButton", "FoldScrim"] },
  { id: "notices", screen: "notices", ds: "§15", title: "ds.scr.notices", tokenGroups: [], components: ["ToastProvider", "QueueLine", "SyncBadge", "Banner", "StatusNote", "Empty", "EmptyFilter", "EmptySearch", "NotFound", "PageNotFound", "LoadFailed", "Skeleton", "Arrive"] },
  { id: "rows", screen: "rows", ds: "§8.3", title: "ds.scr.rows", tokenGroups: [], components: ["SelectedCheck", "DashedFrame", "OpenFrame", "HiddenMark", "NestRadius", "SheetGround"] },
  { id: "haptics", screen: "haptics", ds: "§15.6", title: "ds.scr.haptics", tokenGroups: [], components: [] },
  { id: "brand", screen: "brand", ds: "§18.2", title: "ds.brand.title", tokenGroups: [], components: ["BrandMark", "BrandLogo", "BrandLaunch", "BrandWait", "BrandIntro"] },
  { id: "icons", screen: "icons", ds: "§18.1", title: "ds.scr.icons", tokenGroups: ["statusIcon"], components: ["Icon"] },
  { id: "tokens-color", screen: "base", ds: "§3", title: "ds.sec.color", tokenGroups: ["themes", "highContrast", "statusIcon", "drawing", "drawSign", "houseInk"], components: [] },
  { id: "tokens-text", screen: "base", ds: "§4", title: "ds.sec.text", tokenGroups: ["font"], components: [] },
  { id: "tokens-layout", screen: "spacing", ds: "§5", title: "ds.sec.layout", tokenGroups: ["space", "spaceHalf", "radius", "size", "breakpoint", "layout", "z", "component"], components: [] },
  { id: "tokens-motion", screen: "motion", ds: "§14", title: "ds.sec.motion", tokenGroups: ["motion", "timing"], components: [] },
  { id: "parts-object", screen: "parts", ds: "§12.11", title: "ds.sec.protoObject", tokenGroups: [], components: ["ObjectHeader", "ContactRow", "HeadSummary", "MetaTag", "IconRow", "MainStep", "SummaryLine", "Collapsible", "AccessNote", "ViewSteps", "StepLine"] },
  // the visual language (DS §12.12, founder 21.11, #2350): the parts by its numbers, as the screens use them
  { id: "parts-visual", screen: "parts", ds: "§12.12", title: "ds.sec.visual", tokenGroups: ["rhythm"], components: ["NumberTrio", "ProgressWords", "TonePill", "FigureRow", "CountPill", "TimerLine", "IntervalPlate", "TimeSlot", "TimeStack", "HatchPlate", "ProgressBar", "Segmented"] },
  { id: "parts-lists", screen: "parts", ds: "§12.11", title: "ds.sec.protoLists", tokenGroups: [], components: ["DayCell", "WeekStrip", "MonthHead", "MonthArrows", "MonthPick", "DayStrip", "GroupedList", "ListGroup", "GroupRow", "SelectBar", "SwipeRow", "GroupHead", "GroupRowBody", "GroupHairline", "FoldRow", "FoldFact", "FilterBar", "ChoiceChips", "StatTile", "StatGrid", "StatusPill", "NowCard", "QueueCard", "ModeRow", "ModePick"] },
  // поток Г: the five screen templates (src/ui/templates/*) and their shared parts, in their showcase frame
  { id: "parts-templates", screen: "parts", ds: "§12.11", title: "ds.sec.protoTemplates", tokenGroups: [], components: ["OverviewScreen", "ListScreen", "PullRefreshBox", "ObjectScreen", "EditorScreen", "CalendarScreen", "ViewScreen", "ModulePage", "GuideScreen", "CreateButton", "MoreButton", "HeaderIcons", "HeaderIcon", "HeaderButton", "HeaderBar", "HeaderBig", "HeaderAvatar", "HeaderBack", "HeaderClose", "HeaderPlate", "HeaderFade", "HeaderScroll", "HeaderStill", "FitTitle", "HeadStatus", "SheetHead", "DemoPlate", "DemoDot", "TemplateFrame"] },
  // DS §8.14 (#5582): the step-with-a-picture of a set-up on another site
  { id: "parts-guide", screen: "parts", ds: "§8.14", title: "ds.sec.guide", tokenGroups: [], components: ["GuideStep", "GuidePicture", "LinkRow", "WaitNote", "GuideNote"] },
  { id: "tokens-print", screen: "base", ds: "§19", title: "ds.sec.print", tokenGroups: ["print", "drawingPrint", "shopSheet"], components: [] },
];

/**
 * Components of src/ui/** that are not (yet) shown. Shrinks to nothing when the showcase PRs B and C land (#1093):
 * the guard fails on a component that is neither in a section, nor here, nor in UI_NOT_SHOWN.
 */
export const UI_PENDING: readonly string[] = [
  "Columns", "Meter", "TagChip", "Avatar", "Steps",
  "MultiChips", "FilterRow", "HintsProvider", "ListCard", "CardGrid", "ListCardHeader", "StatusPicker",
  "ListPanel", "Glass", "Menu", "T", "Card", "RowView", "Grid", "MainSide", "SectionTitle", "ListRow", "CardList",
  "Divider", "Screen",
];

/**
 * #3571 (rule 32, «Витрина — как есть»): parts of src/ui that no screen of the app uses yet — the prototype «как будет».
 * The showcase does not draw them; the guard (designSystem.test.ts) keeps this list true both ways: a part here is used by no
 * screen and drawn by no showcase file. A screen starts using one — it leaves this list for a section, shown, in the same PR.
 */
export const UI_UNUSED: Record<string, string> = {
  "ObjectHeaderBar": "the compact «‹ Имя ⌄ ⋯» bar of an object's header on scroll (§12.11 wave 3); no screen puts it in its header yet",
  "ButtonMenu": "a button with a «˅» menu (ui/pairs.tsx); no screen uses it",
};

/**
 * #3571 («Витрина — как есть»): tokens that no screen reads — the showcase marks them «не используется» under the value. The tokens
 * stay (removing one is its own PR, rule 16 spirit for the mirror CSS); the guard (designSystem.test.ts) checks each one is read by
 * nothing in src outside the showcase — a screen starts using it, the mark leaves this list the same PR.
 */
export const UNUSED_TOKENS: Record<string, string> = {
  "size.controlLg": "40 — the old phone button; buttons are component.button.phone",
  "size.field": "34 — the old field height; fields are component.field h / phone",
};

/** components that are plumbing, not something a person sees — each with the reason */
export const UI_NOT_SHOWN: Record<string, string> = {
  "FooterSlotCtx": "the sheet's slot for its content's buttons; nothing to see — `SheetFooter` is the sample (Окна)",
  "InSheetFooter": "a context: a main button in a window's bottom is 44 and full width; seen in every window sample",
  "FooterArea": "drawn by every Sheet at its bottom; seen in the window samples",
  "BorderLabel": "the label on a frame — seen in `SelectField labelOnBorder` (Поля → the pickers)",
  "OneColumn": "a context, not a component: the 360 panel makes every CardGrid inside it one column (#1343) — seen as the client's panel at 1280, e2e 158",
  "Background": "the screen background under everything; seen on every sample",
  "ScreenScrollCtx": "context that lets a form scroll its screen to a wrong field; nothing to see",
  "FieldAnchor": "the place of a required field the screen draws itself (the scroll goes to it); nothing to see — its frame and words are FieldError / Anchored",
  "Scrim": "the dim layer of a sheet; seen in the sheet sample",
  "FitText": "the one-line fit inside MainStep (the total) and GroupHead (a group's word beside its sum, #5381); seen in their samples",
};

/**
 * The variants of the 21.11 pass (#2350; DS §12.14 — the old docs/design/SCREEN-SPECS.md is removed, #3862): a prop of a detail that changes how it looks.
 * The guard (designSystem.test.ts) checks each one three ways: the prop still exists in `src` of the detail, GORIX-DS.md §12.14
 * names it, and the showcase file `shown` draws it (the snippet `use` is in that file). `shown: null` — not a sample of the showcase
 * (a function or a screen part), `why` says where it is seen. A new variant of a detail is added here in the same PR.
 */
export const PART_VARIANTS: readonly { part: string; prop: string; src: string; use: string; shown: string | null; why?: string }[] = [
  { part: "SelectField", prop: "bare", src: "ui/selectField.tsx", use: "<SelectField bare", shown: "Selectors.tsx" },
  { part: "Stepper", prop: "hideLabel", src: "ui/controls.tsx", use: "<Stepper hideLabel", shown: "Selectors.tsx" },
  { part: "Stepper", prop: "compact", src: "ui/controls.tsx", use: "compact", shown: "Selectors.tsx" },
  { part: "ViewTabs", prop: "look", src: "ui/viewTabs.tsx", use: 'look="fit"', shown: "PartsVisual.tsx" },
  { part: "ProgressWords", prop: "caption", src: "ui/figures.tsx", use: "<ProgressWords", shown: "PartsVisual.tsx" },
  { part: "TonePill", prop: "tone", src: "ui/figures.tsx", use: "<TonePill", shown: "PartsVisual.tsx" },
  { part: "CountPill", prop: "n", src: "ui/figures.tsx", use: "<CountPill", shown: "PartsVisual.tsx" },
  { part: "HatchPlate", prop: "label", src: "ui/figures.tsx", use: "<HatchPlate", shown: "PartsVisual.tsx" },
  { part: "IntervalPlate", prop: "near", src: "ui/figures.tsx", use: "<IntervalPlate", shown: "PartsVisual.tsx" },
  { part: "TextField", prop: "big", src: "ui/controls.tsx", use: "<TextField big", shown: "PartsVisual.tsx" },
  { part: "FigureRow", prop: "avatar", src: "ui/figures.tsx", use: "avatar={{", shown: "PartsVisual.tsx" },
  { part: "FigureRow", prop: "iconTone", src: "ui/figures.tsx", use: 'iconTone="ok"', shown: "PartsVisual.tsx" },
  { part: "FigureRow", prop: "tone", src: "ui/figures.tsx", use: 'tone="warn" icon="key"', shown: "PartsVisual.tsx" },
  { part: "NumberTrio", prop: "look", src: "ui/figures.tsx", use: 'look="plain"', shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "bare", src: "ui/nowCard.tsx", use: "\n        bare\n", shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "words", src: "ui/nowCard.tsx", use: "words={{", shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "trioLine", src: "ui/nowCard.tsx", use: "trioLine={{", shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "trioLook", src: "ui/nowCard.tsx", use: 'trioLook="plain"', shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "soon", src: "ui/nowCard.tsx", use: "soon={", shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "window", src: "ui/nowCard.tsx", use: 'window="', shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "big", src: "ui/nowCard.tsx", use: "\n        big\n", shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "mainIcon", src: "ui/nowCard.tsx", use: 'mainIcon="check"', shown: "PartsVisual.tsx" },
  { part: "NowCard", prop: "trio", src: "ui/nowCard.tsx", use: "trio={[", shown: "PartsVisual.tsx" },
  { part: "StatTile", prop: "dense", src: "ui/statTile.tsx", use: "<StatTile dense", shown: "PartsVisual.tsx" },
  { part: "StatTile", prop: "unitTone", src: "ui/statTile.tsx", use: 'unitTone="bad"', shown: "PartsVisual.tsx" },
  { part: "StatTile", prop: "subNote", src: "ui/statTile.tsx", use: "subNote={{", shown: "PartsVisual.tsx" },
  { part: "StatGrid", prop: "cols", src: "ui/statTile.tsx", use: "cols={4}", shown: "PartsVisual.tsx" },
  { part: "ListGroup", prop: "bare", src: "ui/groupedList.tsx", use: "<ListGroup bare", shown: "PartsVisual.tsx" },
  { part: "ListGroup", prop: "count", src: "ui/groupedList.tsx", use: "<ListGroup count={", shown: "PartsVisual.tsx" },
  { part: "TimeSlot", prop: "top", src: "ui/figures.tsx", use: "top={<HatchPlate", shown: "PartsVisual.tsx" },
  { part: "TimeSlot", prop: "oneLine", src: "ui/figures.tsx", use: " oneLine ", shown: "PartsVisual.tsx" },
  { part: "FitTitle", prop: "text", src: "ui/templates/screenHeader.tsx", use: "<FitTitle", shown: "PartsVisual.tsx" },
  { part: "HeadStatus", prop: "status", src: "ui/templates/screenHeader.tsx", use: "<HeadStatus", shown: "PartsVisual.tsx" },
  { part: "MonthArrows", prop: "head", src: "ui/dayStrip.tsx", use: "<MonthArrows", shown: "PartsVisual.tsx" },
  { part: "MonthPick", prop: "head", src: "ui/dayStrip.tsx", use: "<MonthPick", shown: "PartsVisual.tsx" },
  { part: "ListScreen", prop: "chipsAs", src: "ui/templates/ListScreen.tsx", use: 'chipsAs="segment"', shown: "PartsTemplates.tsx" },
  { part: "pastelOf", prop: "name", src: "ui/pastelOf.ts", use: "", shown: null, why: "a function: the pastel of FigureRow avatar (the showcase's «LA») and of the header's avatar; unit test pastelOf.test.ts" },
  { part: "ClientContacts", prop: "onCall", src: "features/client/ClientContacts.tsx", use: "", shown: null, why: "a screen part, not src/ui: the client's «⌄» panel of GroupRow rows; seen on Клиент, e2e of the client header, visual guard client-*" },
];
