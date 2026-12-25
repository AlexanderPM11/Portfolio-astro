using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SimiMobBackend.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class CatalogAndNotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "area",
                table: "courses",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "backend");

            migrationBuilder.AddColumn<string>(
                name: "audience",
                table: "courses",
                type: "character varying(300)",
                maxLength: 300,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "outcome",
                table: "courses",
                type: "character varying(300)",
                maxLength: 300,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<decimal>(
                name: "price_amount",
                table: "courses",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "price_currency",
                table: "courses",
                type: "character varying(3)",
                maxLength: 3,
                nullable: false,
                defaultValue: "USD");

            migrationBuilder.AddColumn<string>(
                name: "requirements",
                table: "courses",
                type: "character varying(1500)",
                maxLength: 1500,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "lesson_notes",
                columns: table => new
                {
                    user_id = table.Column<int>(type: "integer", nullable: false),
                    lesson_id = table.Column<int>(type: "integer", nullable: false),
                    body = table.Column<string>(type: "character varying(4000)", maxLength: 4000, nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_lesson_notes", x => new { x.user_id, x.lesson_id });
                    table.ForeignKey(
                        name: "fk_lesson_notes_lessons_lesson_id",
                        column: x => x.lesson_id,
                        principalTable: "lessons",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_lesson_notes_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_lesson_notes_lesson_id",
                table: "lesson_notes",
                column: "lesson_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "lesson_notes");

            migrationBuilder.DropColumn(
                name: "area",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "audience",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "outcome",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "price_amount",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "price_currency",
                table: "courses");

            migrationBuilder.DropColumn(
                name: "requirements",
                table: "courses");
        }
    }
}
