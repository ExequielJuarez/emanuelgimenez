// Persona que escribió por un canal (una conversación)
module.exports = (sequelize, DataTypes) => {
  const Contacto = sequelize.define(
    "Contacto",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      canal_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      externo_id: { type: DataTypes.STRING(120), allowNull: false },
      nombre: { type: DataTypes.STRING(120), allowNull: true },
      usuario: { type: DataTypes.STRING(80), allowNull: true },
      origen: { type: DataTypes.STRING(20), allowNull: true }, // red real si llega por un conector (Zernio)
      telefono: { type: DataTypes.STRING(30), allowNull: true },
      no_leidos: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      bot_pausado_hasta: { type: DataTypes.DATE, allowNull: true },
      asignado_a: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true }, // empleado que atiende la conversación
      ultimo_mensaje: { type: DataTypes.STRING(255), allowNull: true },
      ultimo_mensaje_en: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: "contacto" }
  );
  Contacto.associate = (db) => {
    Contacto.belongsTo(db.Canal, { as: "canal", foreignKey: "canal_id" });
    Contacto.belongsTo(db.Usuario, { as: "asignado", foreignKey: "asignado_a", constraints: false });
    Contacto.hasMany(db.Mensaje, { as: "mensajes", foreignKey: "contacto_id", onDelete: "CASCADE" });
  };
  return Contacto;
};
