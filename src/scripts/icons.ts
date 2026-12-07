// Os poucos ícones que scripts de página desenham em tempo de execução (o resto vai
// embutido no HTML pelo componente Icon.astro). Mesmos arquivos do Tabler.
import check from "@tabler/icons/outline/check.svg?raw";
import copy from "@tabler/icons/outline/copy.svg?raw";
import alert from "@tabler/icons/outline/alert-circle.svg?raw";
import info from "@tabler/icons/outline/info-circle.svg?raw";
import x from "@tabler/icons/outline/x.svg?raw";
import arrowUp from "@tabler/icons/outline/arrow-up.svg?raw";
import arrowDown from "@tabler/icons/outline/arrow-down.svg?raw";

const clean = (svg: string) =>
  svg
    .replace(/\s+class="[^"]*"/, "")
    .replace(/width="24"/, 'width="18"')
    .replace(/height="24"/, 'height="18"')
    .replace(/stroke-width="2"/, 'stroke-width="1.8" aria-hidden="true"')
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, "");

export const icons = {
  check: clean(check),
  copy: clean(copy),
  alert: clean(alert),
  info: clean(info),
  x: clean(x),
  arrowUp: clean(arrowUp),
  arrowDown: clean(arrowDown),
};
