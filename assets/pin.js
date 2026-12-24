// 스크롤하는 동안 내용(stage)을 화면 가운데에 붙잡아 두는 구역의 위치 계산.
// 구역의 높이는 내용 + 스크롤 길이(--travel)뿐이라, 화면이 커도 구역 사이에 빈칸이 생기지 않아요.
export function createPin(section, stage) {
  const header = document.querySelector('.site-header');
  const wide = getComputedStyle(document.documentElement);
  let hold = 0;

  function place() {
    const under = header.offsetHeight;
    hold = Math.round(Math.max(under + 12, under + (innerHeight - under - stage.offsetHeight) / 2));
    stage.style.top = `${hold}px`;
    // 메뉴로 바로 왔을 때 붙잡히는 자리에서 멈추게 해요.
    const space = parseFloat(getComputedStyle(section).paddingTop) || 0;
    section.style.scrollMarginTop = `${hold - space - (parseFloat(wide.scrollPaddingTop) || 0)}px`;
  }
  return {
    place,
    release() { stage.style.top = ''; section.style.scrollMarginTop = ''; },
    start: () => section.getBoundingClientRect().top + scrollY + (parseFloat(getComputedStyle(section).paddingTop) || 0) - hold,
    range: () => Math.max(1, parseFloat(getComputedStyle(section, '::after').height) || 0),
  };
}
