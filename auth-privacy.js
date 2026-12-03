const trigger = document.querySelector("#authPrivacyTrigger");
const dialog = document.querySelector("#authPrivacyDialog");

if (!(trigger instanceof HTMLButtonElement) || !(dialog instanceof HTMLDialogElement)) {
  throw new Error("AI helper privacy dialog markup is missing.");
}

trigger.addEventListener("click", () => dialog.showModal());

dialog.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => dialog.close());
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});
