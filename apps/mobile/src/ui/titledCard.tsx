import { Fragment, type ReactNode } from "react";
import { View } from "react-native";
import { size, space } from "@octo/design-tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { GroupHairline, groupRows } from "./groupedList";
import { Icon, T, type IconKey } from "./primitives";
import { Card, RowView } from "./surfaces";

/**
 * A card with its title inside (DS §8.9, #5571, the founder's prototype of the estimate): the title `heading` on the left (an `icon` before it,
 * `help` after), the content under it. `list` — rows (`GroupRow`): a hairline between two of them, from the words; else the content as it is,
 * `TitledCardRow` gives a row the card's sides.
 */
export function TitledCard({ title, icon, help, list, inset, children, testID }: { title: string; icon?: IconKey; help?: ReactNode; list?: boolean; /** where a hairline starts, as in `ListGroup` */ inset?: number; children: ReactNode; testID?: string }) {
  const { c } = useTheme();
  const rows = list ? groupRows(children) : [];
  if (list && !rows.length) return null;
  return (
    <View testID={testID}>
      <Card style={{ padding: 0, paddingTop: space[3], paddingBottom: list ? 0 : space[3], gap: space[1] }}>
        <RowView gap={space[2]} style={{ paddingHorizontal: space[4] }}>
          {icon ? <Icon name={icon} s={size.iconMd} color={c.mut} /> : null}
          <T v="heading" style={{ flexShrink: 1 }}>
            {title}
          </T>
          {help}
        </RowView>
        {list ? (
          <View>
            {rows.map((r, i) => (
              <Fragment key={i}>
                {i ? <GroupHairline inset={inset} /> : null}
                {r}
              </Fragment>
            ))}
          </View>
        ) : (
          children
        )}
      </Card>
    </View>
  );
}

/** a row of `TitledCard` that is not a `GroupRow`: the card's sides */
export function TitledCardRow({ children }: { children: ReactNode }) {
  return <View style={{ paddingHorizontal: space[4], paddingVertical: space[1] }}>{children}</View>;
}
