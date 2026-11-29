// Chatbot de respuestas automáticas
module.exports = (sequelize, DataTypes) => {
  const Chatbot = sequelize.define(
    "Chatbot",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      nombre: { type: DataTypes.STRING(80), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      canales: { type: DataTypes.STRING(255), allowNull: true }, // "1,3" (vacío = todos)
      bienvenida: { type: DataTypes.TEXT, allowNull: true },
      respuesta_defecto: { type: DataTypes.TEXT, allowNull: true },
      palabras_humano: { type: DataTypes.STRING(255), allowNull: true },
      respuesta_humano: { type: DataTypes.TEXT, allowNull: true },
      pausa_minutos: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 60 },
    },
    { tableName: "chatbot" }
  );
  Chatbot.associate = (db) => {
    Chatbot.hasMany(db.ChatbotRegla, { as: "reglas", foreignKey: "chatbot_id", onDelete: "CASCADE" });
  };
  return Chatbot;
};
