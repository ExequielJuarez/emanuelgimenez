// "hace 5 min", "hace 3 h", "hace 4 días"
module.exports = (fecha) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(fecha)) / 60000));
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
};
