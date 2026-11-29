import type { Meta, StoryObj } from "@storybook/react";
import { setCssVHDecorator } from "../../../../../../.storybook/decorators";
import SettingsPanel from ".";

const meta = {
  title: "Components/Settings Panel",
  component: SettingsPanel,
  tags: ["autodocs"],
  decorators: [setCssVHDecorator],
} satisfies Meta<typeof SettingsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
