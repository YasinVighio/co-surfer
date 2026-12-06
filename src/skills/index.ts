import { z } from 'zod';
import type { ToolSpec } from '@/background/model/provider';
import * as ask_user from './ask_user';
import * as attach_file_to_input from './attach_file_to_input';
import * as click_element from './click_element';
import * as close_tab from './close_tab';
import * as extract_data from './extract_data';
import * as find_elements from './find_elements';
import * as get_selection from './get_selection';
import * as get_tab_context from './get_tab_context';
import * as go_back from './go_back';
import * as hover_element from './hover_element';
import * as inspect_element from './inspect_element';
import * as list_attachments from './list_attachments';
import * as list_tabs from './list_tabs';
import * as navigate_to from './navigate_to';
import * as open_tab from './open_tab';
import * as present_plan from './present_plan';
import * as read_attachment from './read_attachment';
import * as read_console from './read_console';
import * as read_network from './read_network';
import * as read_page from './read_page';
import * as read_tab from './read_tab';
import * as scroll_page from './scroll_page';
import * as search_attachment from './search_attachment';
import * as search_page_source from './search_page_source';
import * as select_option from './select_option';
import * as submit_form from './submit_form';
import * as switch_tab from './switch_tab';
import * as type_text from './type_text';
import * as wait_for from './wait_for';
import type { Mode, SkillModule } from './types';

// Registry key = skill name = file name (verb_noun). get_table_rows waits for spreadsheet support
// (attachments are .txt and .md only for now).
export const SKILLS: Record<string, SkillModule> = {
  list_tabs,
  get_tab_context,
  read_tab,
  read_page,
  find_elements,
  search_page_source,
  inspect_element,
  read_console,
  read_network,
  extract_data,
  get_selection,
  list_attachments,
  read_attachment,
  search_attachment,
  ask_user,
  present_plan,
  click_element,
  hover_element,
  type_text,
  select_option,
  submit_form,
  scroll_page,
  wait_for,
  navigate_to,
  go_back,
  switch_tab,
  open_tab,
  close_tab,
  attach_file_to_input,
};

export function toolSpecs(mode: Mode): ToolSpec[] {
  return Object.entries(SKILLS)
    .filter(([, s]) => s.modes.includes(mode))
    .map(([name, s]) => {
      const { $schema: _omit, ...parameters } = z.toJSONSchema(s.schema) as Record<string, unknown>;
      return { name, description: s.description, parameters };
    });
}
