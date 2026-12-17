// Un mensaje de una conversación (entrante o saliente)
module.exports = (sequelize, DataTypes) => {
  const Mensaje = sequelize.define(
    "Mensaje",
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      contacto_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      direccion: { type: DataTypes.ENUM("entrante", "saliente"), allowNull: false },
      autor: { type: DataTypes.ENUM("contacto", "agente", "bot"), allowNull: false },
      tipo: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "texto" },
      texto: { type: DataTypes.TEXT, allowNull: true },
      media_url: { type: DataTypes.STRING(500), allowNull: true },
      externo_id: { type: DataTypes.STRING(190), allowNull: true },
      estado: { type: DataTypes.ENUM("recibido", "enviado", "simulado", "error"), allowNull: false, defaultValue: "recibido" },
      error: { type: DataTypes.STRING(255), allowNull: true },
      usuario_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
    },
    { tableName: "mensaje" }
  );
  Mensaje.associate = (db) => {
    Mensaje.belongsTo(db.Contacto, { as: "contacto", foreignKey: "contacto_id" });
    // Quién respondió desde el panel (para ver qué empleado contestó)
    Mensaje.belongsTo(db.Usuario, { as: "agente", foreignKey: "usuario_id", constraints: false });
  };
  return Mensaje;
};
