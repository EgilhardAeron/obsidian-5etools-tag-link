const text = typeof DICE_CSS === "undefined" ? "" : DICE_CSS;
module.exports = {text,css:text.split("</style><style>")};
