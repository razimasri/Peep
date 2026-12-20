// Collapses the left sidebar to an icon rail; the choice is global, not per library.
const KEY = "peep:sidebar";
const workspace = document.getElementById("bank-workspace");
const toggle = document.getElementById("sidebar-toggle");

function apply(collapsed) {
  workspace.classList.toggle("sidebar-rail", collapsed);
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.setAttribute("aria-label", label);
  toggle.title = label;
}

function stored() {
  try { return localStorage.getItem(KEY) === "collapsed"; } catch { return false; }
}

// Visible text stays in the accessibility tree; on the rail it also becomes a tooltip.
for (const label of document.querySelectorAll(".sidebar .nav-label")) label.parentElement.title = label.textContent;
const bankName = document.getElementById("bank-name");
const changeBank = document.getElementById("change-bank");
new MutationObserver(() => {
  changeBank.title = bankName.textContent ? `Change library (${bankName.textContent})` : "Change library";
}).observe(bankName, { childList: true, characterData: true, subtree: true });

apply(stored());
toggle.onclick = () => {
  const collapsed = !workspace.classList.contains("sidebar-rail");
  apply(collapsed);
  try { localStorage.setItem(KEY, collapsed ? "collapsed" : "expanded"); } catch { /* storage unavailable */ }
};
