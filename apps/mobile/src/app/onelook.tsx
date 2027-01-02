/** Mock for the founder's sheets (#5151) — proto only, never merged. */
import { View } from "react-native";
import { space } from "@octo/design-tokens";
import { SelectField } from "@/ui/selectField";
import { Screen } from "@/ui/surfaces";

const FIELDS: [string, string][] = [["Клиент", "Sarah Mitchell"], ["Тип работы", "Ремонт ванной"], ["Направление", "Без направления"], ["Дата", "сб, 2 янв."], ["Начало", "9:00 AM"], ["Мастер", "Alex Petrov"], ["Источник", "Thumbtack"]];

export default function OneLook() {
  return (
    <Screen title="Новая работа">
      <View testID="sample" style={{ gap: space[3] }}>
        {FIELDS.map(([label, value]) => <SelectField key={label} label={label} value="v" onChange={() => {}} items={[{ key: "v", label: value }]} />)}
      </View>
    </Screen>
  );
}
