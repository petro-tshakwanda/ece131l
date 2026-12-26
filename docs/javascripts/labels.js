// Gives the theme's checkboxes a name that screen readers can announce.
document.querySelectorAll("input[type=checkbox], input[type=radio]").forEach(function (input) {
  if (input.labels && input.labels.length && input.labels[0].textContent.trim()) return;
  if (input.hasAttribute("aria-label")) return;
  var item = input.closest("li.task-list-item");
  var names = { __search: "Toggle search", __drawer: "Toggle menu" };
  input.setAttribute("aria-label", item ? item.textContent.trim() : names[input.id] || "Toggle section");
});

// Wide tables scroll sideways on a phone; let the keyboard reach them.
addEventListener("load", function () {
  document.querySelectorAll(".md-typeset__scrollwrap").forEach(function (box) {
    if (box.scrollWidth > box.clientWidth) { box.tabIndex = 0; box.setAttribute("role", "region"); box.setAttribute("aria-label", "Table, scrolls sideways"); }
  });
});
